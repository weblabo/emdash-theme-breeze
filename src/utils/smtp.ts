/**
 * Lightweight SMTP client for Cloudflare Workers (nodejs_compat).
 * Supports port 587 (STARTTLS) and port 465 (implicit TLS), AUTH LOGIN and AUTH PLAIN.
 */

export interface SmtpConfig {
	host: string;
	port: number;
	secure: "starttls" | "tls";
	user: string;
	pass: string;
	fromEmail: string;
	fromName?: string;
}

export interface SmtpMessage {
	to: string;
	replyTo?: string;
	subject: string;
	text: string;
}

interface SmtpReply {
	code: number;
	lines: string[];
}

interface SmtpSocket {
	readReply(): Promise<SmtpReply>;
	write(data: string): Promise<void>;
	startTls(): Promise<SmtpReply>;
	destroy(): void;
}

const SMTP_LINE_LIMIT = 8192;

function encodeUtf8(input: string): Uint8Array {
	return new TextEncoder().encode(input);
}

function decodeUtf8(input: Uint8Array): string {
	return new TextDecoder().decode(input);
}

function toBase64(input: string): string {
	const bytes = encodeUtf8(input);
	let bin = "";
	for (const b of bytes) bin += String.fromCharCode(b);
	return btoa(bin);
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
	const total = chunks.reduce((n, c) => n + c.length, 0);
	const out = new Uint8Array(total);
	let offset = 0;
	for (const c of chunks) {
		out.set(c, offset);
		offset += c.length;
	}
	return out;
}

function indexOfCrlf(buf: Uint8Array): number {
	for (let i = 0; i + 1 < buf.length; i++) {
		if (buf[i] === 13 && buf[i + 1] === 10) return i;
	}
	return -1;
}

function isWorkerd(): boolean {
	return (
		typeof navigator !== "undefined" &&
		typeof navigator.userAgent === "string" &&
		navigator.userAgent.includes("Cloudflare-Workers")
	);
}

function sanitizeHeader(value: string): string {
	return value.replace(/[\r\n]/g, " ");
}

function encodeHeader(value: string): string {
	const sanitized = sanitizeHeader(value);
	if (!/[^\x20-\x7E]/.test(sanitized)) return sanitized;
	const chunks: string[] = [];
	let current = "";
	let currentBytes = 0;
	for (const char of sanitized) {
		const b = encodeUtf8(char).length;
		if (current && currentBytes + b > 36) {
			chunks.push(`=?UTF-8?B?${toBase64(current)}?=`);
			current = "";
			currentBytes = 0;
		}
		current += char;
		currentBytes += b;
	}
	if (current) chunks.push(`=?UTF-8?B?${toBase64(current)}?=`);
	return chunks.join(" ");
}

function formatAddress(email: string, name?: string): string {
	const safeEmail = sanitizeHeader(email);
	return name ? `${encodeHeader(name)} <${safeEmail}>` : safeEmail;
}

function buildMime(config: SmtpConfig, message: SmtpMessage): string {
	const domain = config.fromEmail.split("@")[1] || "site.invalid";
	const headers = [
		`From: ${formatAddress(config.fromEmail, config.fromName)}`,
		`To: ${sanitizeHeader(message.to)}`,
		...(message.replyTo ? [`Reply-To: ${sanitizeHeader(message.replyTo)}`] : []),
		`Subject: ${encodeHeader(message.subject)}`,
		`Date: ${new Date().toUTCString()}`,
		`Message-ID: <${crypto.randomUUID()}@${domain}>`,
		`MIME-Version: 1.0`,
		`Content-Type: text/plain; charset=utf-8`,
		`Content-Transfer-Encoding: base64`,
	];
	const body = toBase64(message.text).replace(/.{1,76}/g, "$&\r\n").trimEnd();
	return `${headers.join("\r\n")}\r\n\r\n${body}`;
}

async function connectSocket(
	host: string,
	port: number,
	secure: "starttls" | "tls",
	signal: AbortSignal,
): Promise<SmtpSocket> {
	const [{ connect: netConnect, isIP }, { connect: tlsConnect }] = await Promise.all([
		import("node:net"),
		import("node:tls"),
	]);
	signal.throwIfAborted();
	const isIp = isIP(host) !== 0;
	const tlsOpts = isWorkerd() || isIp ? { host } : { host, servername: host };

	return new Promise((resolve, reject) => {
		const initial =
			secure === "tls" ? tlsConnect({ port, ...tlsOpts }) : netConnect({ host, port });

		const onAbort = () => {
			initial.destroy();
			reject(signal.reason);
		};
		const onError = (err: unknown) => {
			signal.removeEventListener("abort", onAbort);
			reject(err);
		};

		signal.addEventListener("abort", onAbort, { once: true });
		initial.once("error", onError);
		initial.once(secure === "tls" ? "secureConnect" : "connect", () => {
			signal.removeEventListener("abort", onAbort);
			initial.off("error", onError);

			let current: typeof initial = initial;
			let pending = new Uint8Array(0);
			let lines: string[] = [];
			const replies: SmtpReply[] = [];
			let waiter: {
				resolve: (r: SmtpReply) => void;
				reject: (e: unknown) => void;
			} | null = null;
			let failure: unknown = null;

			const fail = (err: unknown) => {
				if (failure) return;
				failure = err;
				const w = waiter;
				waiter = null;
				w?.reject(err);
				current.destroy();
			};

			const onData = (chunk: Uint8Array) => {
				pending = new Uint8Array(concatBytes([pending, chunk]));
				for (let idx = indexOfCrlf(pending); idx >= 0; idx = indexOfCrlf(pending)) {
					const line = decodeUtf8(pending.subarray(0, idx));
					pending = pending.slice(idx + 2);
					lines.push(line);
					if (line[3] === "-") continue;
					const reply: SmtpReply = {
						code: Number.parseInt(lines[0]?.slice(0, 3) ?? "", 10),
						lines,
					};
					lines = [];
					const w = waiter;
					waiter = null;
					if (w) w.resolve(reply);
					else replies.push(reply);
				}
				if (pending.length > SMTP_LINE_LIMIT) {
					fail(new Error("SMTP reply line too long"));
				}
			};

			const onEnd = () => fail(new Error("SMTP connection closed unexpectedly"));
			const attach = (sock: typeof initial) => {
				sock.on("data", onData);
				sock.on("end", onEnd);
				sock.on("close", onEnd);
				sock.on("error", fail);
			};
			const detach = (sock: typeof initial) => {
				sock.off("data", onData);
				sock.off("end", onEnd);
				sock.off("close", onEnd);
				sock.off("error", fail);
			};

			attach(initial);

			const write = (data: string) =>
				new Promise<void>((res, rej) => {
					if (failure) return rej(failure);
					current.write(encodeUtf8(data), (err?: Error | null) => {
						if (err) rej(err);
						else res();
					});
				});

			const smtpSock: SmtpSocket = {
				readReply: () =>
					new Promise((res, rej) => {
						const queued = replies.shift();
						if (queued) return res(queued);
						if (failure) return rej(failure);
						waiter = { resolve: res, reject: rej };
					}),
				write,
				startTls: () =>
					new Promise((res, rej) => {
						if (replies.length > 0) {
							return rej(new Error("Unexpected SMTP reply before STARTTLS"));
						}
						waiter = {
							reject: rej,
							resolve: (reply) => {
								if (reply.code !== 220) return res(reply);
								const plain = current;
								detach(plain);
								plain.on("error", () => {});
								const secured = tlsConnect({ socket: plain, ...tlsOpts });
								current = secured;
								attach(secured);
								const handshake = { resolve: () => {}, reject: rej };
								waiter = handshake;
								secured.once("secureConnect", () => {
									if (waiter === handshake) waiter = null;
									res(reply);
								});
							},
						};
						write("STARTTLS\r\n").catch(rej);
					}),
				destroy: () => current.destroy(),
			};

			signal.addEventListener("abort", () => smtpSock.destroy(), { once: true });
			resolve(smtpSock);
		});
	});
}

function expectCode(reply: SmtpReply, expected: number | number[], context: string) {
	const codes = Array.isArray(expected) ? expected : [expected];
	if (!codes.includes(reply.code)) {
		throw new Error(`SMTP ${context} failed: ${reply.code} ${reply.lines.join(" | ")}`);
	}
}

function parseEhloExtensions(reply: SmtpReply): Map<string, string[]> {
	const map = new Map<string, string[]>();
	for (const line of reply.lines.slice(1)) {
		const [kw, ...params] = line.slice(4).toUpperCase().split(/[\s=]+/);
		if (kw) map.set(kw, [...(map.get(kw) ?? []), ...params]);
	}
	return map;
}

export async function sendSmtpEmail(config: SmtpConfig, message: SmtpMessage): Promise<void> {
	if (config.port === 25) {
		throw new Error("SMTP port 25 is not supported. Use 587 (STARTTLS) or 465 (TLS).");
	}
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(new Error("SMTP timeout")), 20000);
	let sock: SmtpSocket | undefined;

	try {
		sock = await connectSocket(config.host, config.port, config.secure, controller.signal);
		const send = async (cmd: string) => sock!.write(`${cmd}\r\n`);
		const recv = async (context: string, expected: number | number[]) => {
			const r = await sock!.readReply();
			expectCode(r, expected, context);
			return r;
		};

		await recv("greeting", 220);
		const ehloDomain = config.fromEmail.split("@")[1] || "localhost";
		await send(`EHLO ${ehloDomain}`);
		let ext = parseEhloExtensions(await recv("EHLO", 250));

		if (config.secure === "starttls") {
			if (!ext.has("STARTTLS")) {
				throw new Error(`SMTP server ${config.host} does not support STARTTLS`);
			}
			const r = await sock.startTls();
			expectCode(r, 220, "STARTTLS");
			await send(`EHLO ${ehloDomain}`);
			ext = parseEhloExtensions(await recv("EHLO after STARTTLS", 250));
		}

		const user = config.user.trim();
		const pass = config.pass.trim();
		const auth = ext.get("AUTH") ?? [];
		if (auth.includes("LOGIN")) {
			await send("AUTH LOGIN");
			await recv("AUTH LOGIN", 334);
			await send(toBase64(user));
			await recv("AUTH username", 334);
			await send(toBase64(pass));
			await recv("AUTH password", 235);
		} else if (auth.includes("PLAIN")) {
			await send(`AUTH PLAIN ${toBase64(`\0${user}\0${pass}`)}`);
			await recv("AUTH PLAIN", 235);
		} else {
			throw new Error(`SMTP server does not offer AUTH PLAIN or LOGIN (${auth.join(", ")})`);
		}

		await send(`MAIL FROM:<${sanitizeHeader(config.fromEmail)}>`);
		await recv("MAIL FROM", 250);
		await send(`RCPT TO:<${sanitizeHeader(message.to)}>`);
		await recv("RCPT TO", [250, 251]);
		await send("DATA");
		await recv("DATA", 354);

		const mime = buildMime(config, message).replace(/^\./gm, "..");
		await sock.write(`${mime}\r\n.\r\n`);
		await recv("DATA end", 250);

		try {
			await send("QUIT");
		} catch {
			// Ignore QUIT error after acceptance
		}
	} finally {
		clearTimeout(timer);
		sock?.destroy();
	}
}
