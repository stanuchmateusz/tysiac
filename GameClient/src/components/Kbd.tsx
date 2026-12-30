import { type JSX } from "solid-js";

export default function Kbd(props: { children: JSX.Element; class?: string }) {
    return (
        <kbd aria-hidden="true" class={`kbd ${(props.class ?? "")}`.trim()}>
            {props.children}
        </kbd>
    );
}
