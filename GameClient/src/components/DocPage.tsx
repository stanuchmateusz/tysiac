import { type JSX } from "solid-js";

type DocPageProps = {
    title: string;
    subtitle?: JSX.Element;
    children: JSX.Element;
};

const DocPage = (props: DocPageProps) => (
    <div class="w-full flex justify-center p-3 sm:p-6">
        <article class="panel panel-framed w-full max-w-3xl px-6 sm:px-12 py-10">
            <a href="/" class="link text-sm">← Powrót</a>
            <h1 class="title text-4xl sm:text-5xl text-ink mt-4">{props.title}</h1>
            {props.subtitle && <p class="text-sm text-ink-muted mt-2">{props.subtitle}</p>}
            <hr class="rule my-6" />
            <div class="doc text-ink-soft leading-relaxed">{props.children}</div>
        </article>
    </div>
);

export default DocPage;
