import type { ReactNode } from "react";

export default function Kbd({ children, className = "" }: { children: ReactNode; className?: string }) {
    return (
        <kbd aria-hidden="true" className={`kbd ${className}`.trim()}>
            {children}
        </kbd>
    );
}
