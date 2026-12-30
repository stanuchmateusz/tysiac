import { watch } from "../utils/watch";
import { createSignal } from "solid-js";
import { FaLock } from "./icons";
import MusicService from "../services/MusicService";

interface PasswordPromptModalProps {
    isOpen: boolean;
    roomCode: string;
    hostNickname?: string;
    initialError?: string | null;
    onClose: () => void;
    onSubmit: (password: string) => Promise<void>;
}

const PasswordPromptModal = (props: PasswordPromptModalProps) => {
    const [password, setPassword] = createSignal("");
    const [error, setError] = createSignal<string | null>(props.initialError ?? null);
    const [isSubmitting, setIsSubmitting] = createSignal(false);
    let input: HTMLInputElement | undefined;

    watch(() => [props.isOpen, props.initialError], () => {
        if (props.isOpen) {
            setPassword("");
            setError(props.initialError ?? null);
            setIsSubmitting(false);
            setTimeout(() => input?.focus(), 50);
        }
    });

    const handleSubmit = async (e?: SubmitEvent) => {
        if (e) e.preventDefault();
        if (!password().trim()) {
            setError("Wprowadź hasło");
            return;
        }

        setIsSubmitting(true);
        setError(null);
        MusicService.playClick();
        try {
            await props.onSubmit(password().trim());
        } catch (err: any) {
            setError(err?.message || "Błąd podczas dołączania");
            setIsSubmitting(false);
        }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
            props.onClose();
        }
    };

    return <>{!props.isOpen ? null : (
        <div
            class="dialog-backdrop z-[200]"
            onKeyDown={handleKeyDown}
            role="dialog"
            aria-modal="true"
            aria-labelledby="password-prompt-title"
        >
            <div class="panel panel-framed px-6 sm:px-8 py-7 flex flex-col max-w-sm w-full animate-fade-in">
                <div class="flex items-center gap-2 text-wine eyebrow mb-1">
                    <FaLock size={12} />
                    <span>Wymagane hasło</span>
                </div>
                <h2 id="password-prompt-title" class="title text-2xl text-ink mb-2">
                    Hasło do pokoju
                </h2>
                <p class="text-sm text-ink-soft mb-5">
                    {props.hostNickname ? (
                        <>Pokój gracza <strong class="text-ink">{props.hostNickname}</strong> (<span class="font-mono">{props.roomCode}</span>) jest zabezpieczony hasłem.</>
                    ) : (
                        <>Pokój <span class="font-mono">{props.roomCode}</span> wymaga hasła do dołączenia.</>
                    )}
                </p>

                <form onSubmit={handleSubmit} class="flex flex-col gap-3">
                    <input
                        ref={input}
                        type="password"
                        placeholder="Hasło do pokoju"
                        value={password()}
                        onInput={(e) => {
                            setPassword(e.target.value);
                            if (error()) setError(null);
                        }}
                        maxlength={32}
                        class="field text-base w-full"
                        disabled={isSubmitting()}
                    />

                    {error() && (
                        <p class="text-wine text-xs font-semibold animate-fade-in">
                            {error()}
                        </p>
                    )}

                    <div class="flex gap-2.5 mt-2">
                        <button
                            type="button"
                            class="btn btn-secondary flex-1"
                            onClick={() => {
                                MusicService.playClick();
                                props.onClose();
                            }}
                            disabled={isSubmitting()}
                        >
                            Anuluj
                        </button>
                        <button
                            type="submit"
                            class="btn btn-primary flex-1"
                            disabled={isSubmitting() || !password().trim()}
                        >
                            {isSubmitting() ? "Dołączanie…" : "Dołącz"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )}</>;
};

export default PasswordPromptModal;
