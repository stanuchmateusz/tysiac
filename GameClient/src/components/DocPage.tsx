import type { ReactNode } from "react";

type DocPageProps = {
    title: string;
    subtitle?: ReactNode;
    children: ReactNode;
};

const DocPage = ({ title, subtitle, children }: DocPageProps) => (
    <div className="w-full flex justify-center p-3 sm:p-6">
        <article className="panel panel-framed w-full max-w-3xl px-6 sm:px-12 py-10">
            <a href="/" className="link text-sm">← Powrót</a>
            <h1 className="title text-4xl sm:text-5xl text-ink mt-4">{title}</h1>
            {subtitle && <p className="text-sm text-ink-muted mt-2">{subtitle}</p>}
            <hr className="rule my-6" />
            <div className="doc text-ink-soft leading-relaxed">{children}</div>
        </article>
    </div>
);

export default DocPage;
