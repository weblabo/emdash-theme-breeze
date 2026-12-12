import React, { type ComponentProps, type ReactNode } from "react";
import "./check-controls.css";

export function CheckHeader({children}: {children: ReactNode}) {
    return <header className="plugin-check-header">{children}</header>;
}

export function ScanButton({running, hasResults, disabled, onClick}: {
    running: boolean; hasResults: boolean; disabled?: boolean; onClick: () => void;
}) {
    return <button type="button" className="plugin-button plugin-button--primary"
        disabled={running || disabled} onClick={onClick}>
        {running ? "スキャン中..." : hasResults ? "再スキャン" : "スキャンを実行"}
    </button>;
}

export function ResultFilter({label, children, ...props}: ComponentProps<"select"> & {label: string}) {
    return <select {...props} aria-label={label} className="plugin-check-filter">{children}</select>;
}
