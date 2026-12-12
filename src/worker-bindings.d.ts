declare namespace Cloudflare {
 interface Env {
  CONTACT_LIMIT: RateLimit;
  VIEW_LIMIT: RateLimit;
  ZIPCODE_LIMIT: RateLimit;
  CHAT_LIMIT: RateLimit;
  AI_SEARCH?: AiSearchNamespace;
  AI_SEARCH_INSTANCE?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
 }
}
declare module "satori/layout.wasm" { const module: WebAssembly.Module; export default module; }
