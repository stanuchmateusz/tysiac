import { watch } from "../utils/watch";
import { createMemo, createSignal, onMount } from "solid-js";
import { FaVolumeUp, FaVolumeMute, FaChevronLeft, FaChevronRight } from "./icons";
import { cardSizeCookieName, cardSortCookieName, deckSkinCookieName, getCookie, musicMutedCookieName, musicVolumeCookieName, setCookie, soundMutedCookieName, soundVolumeCookieName, userIdCookieName } from '../utils/Cookies';
import MusicService from '../services/MusicService';
import {
    addStoredSkinCode,
    getSelectableDeckSkins,
    unlockSkinCode,
} from '../services/CustomsService';
import FloatingWindow from './FloatingWindow';
import Avatar from './Avatar';
import AvatarPicker from './AvatarPicker';
import { getSelectedAvatar, setSelectedAvatar } from '../utils/Avatars';
import { parseCardSort, serializeCardSort, SUIT_ICONS } from '../utils/CardUtils';

interface OptionsProps {
    isOpen: boolean;
    onClose: () => void;
}

const Options = (props: OptionsProps) => {

    const [musicVolume, setMusicVolume] = createSignal<number>((() => {
        const savedMusicVolume = getCookie(musicVolumeCookieName);
        return savedMusicVolume ? parseInt(savedMusicVolume, 10) : 10; // Default 10%
    })());
    const [soundVolume, setSoundVolume] = createSignal<number>((() => {
        const savedSoundVolume = getCookie(soundVolumeCookieName);
        return savedSoundVolume ? parseInt(savedSoundVolume, 10) : 50; // Default 50%
    })());
    const [availableDeckSkins, setAvailableDeckSkins] = createSignal<string[]>(['default']);
    const [selectedDeckSkin, setSelectedDeckSkin] = createSignal<string>(getCookie(deckSkinCookieName) || 'default');
    const [skinCodeInput, setSkinCodeInput] = createSignal('');
    const [skinCodeMessage, setSkinCodeMessage] = createSignal<string | null>(null);
    const [skinCodeError, setSkinCodeError] = createSignal(false);
    const [unlockBusy, setUnlockBusy] = createSignal(false);

    const refreshSelectableSkins = async () => {
        try {
            const skins = await getSelectableDeckSkins();
            setAvailableDeckSkins(skins);
            const current = getCookie(deckSkinCookieName) || 'default';
            if (!skins.includes(current)) {
                setCookie(deckSkinCookieName, 'default', 365);
                setSelectedDeckSkin('default');
            } else {
                setSelectedDeckSkin(current);
            }
        } catch (error) {
            console.error('Error fetching deck skins:', error);
            setAvailableDeckSkins(['default']);
            setSelectedDeckSkin('default');
            setCookie(deckSkinCookieName, 'default', 365);
        }
    };

    watch(() => [props.isOpen], () => {
        if (!props.isOpen) return;
        void refreshSelectableSkins();
    });

    const [isMusicMuted, setIsMusicMuted] = createSignal<boolean>((() => {
        const savedMuteState = getCookie(musicMutedCookieName);
        return savedMuteState === "true";
    })());
    const [isSoundMuted, setIsSoundMuted] = createSignal<boolean>((() => {
        const savedMuteState = getCookie(soundMutedCookieName);
        return savedMuteState === "true";
    })());

    const [playerId, setPlayerId] = createSignal<string | null>(null);
    const avatar = createMemo(getSelectedAvatar);
    const [cardSize, setCardSize] = createSignal<string>(getCookie(cardSizeCookieName) ?? "m"); // Default card size
    const [cardSort, setCardSort] = createSignal(parseCardSort(getCookie(cardSortCookieName)));

    watch(() => [cardSize()], () => {
        setCookie(cardSizeCookieName, cardSize().toString(), 365);
    });

    watch(() => [cardSort()], () => {
        setCookie(cardSortCookieName, serializeCardSort(cardSort()), 365);
    });

    watch(() => [musicVolume(), isMusicMuted()], () => {
        setCookie(musicVolumeCookieName, musicVolume().toString(), 365);
        setCookie(musicMutedCookieName, isMusicMuted().toString(), 365);
        MusicService.setBackgroundMusicVolume(isMusicMuted() ? 0 : musicVolume());
    });

    watch(() => [soundVolume(), isSoundMuted()], () => {
        setCookie(soundVolumeCookieName, soundVolume().toString(), 365);
        setCookie(soundMutedCookieName, isSoundMuted().toString(), 365);
    });

    onMount(() => {
        const localId = getCookie(userIdCookieName);
        if (localId) setPlayerId(localId);
    });

    const handleUnlockSkin = async () => {
        const code = skinCodeInput().trim();
        if (!code || unlockBusy()) return;

        setUnlockBusy(true);
        setSkinCodeMessage(null);
        setSkinCodeError(false);
        try {
            const skinId = await unlockSkinCode(code);
            addStoredSkinCode(code);
            setSkinCodeInput('');
            setSkinCodeMessage(`Odblokowano skórkę: ${skinId}`);
            setSkinCodeError(false);
            await refreshSelectableSkins();
        } catch {
            setSkinCodeMessage('Nieprawidłowy kod');
            setSkinCodeError(true);
        } finally {
            setUnlockBusy(false);
        }
    };

    const moveSuit = (index: number, direction: -1 | 1) => {
        const target = index + direction;
        if (target < 0 || target >= cardSort().suitOrder.length) return;
        setCardSort((prev) => {
            const suitOrder = [...prev.suitOrder];
            const [moved] = suitOrder.splice(index, 1);
            suitOrder.splice(target, 0, moved);
            return { ...prev, suitOrder };
        });
    };

    return <>{!props.isOpen ? null : (
        <FloatingWindow title="Ustawienia" onClose={props.onClose} storageKey="options" anchor="top-right" width={380}>
            <div class="flex flex-col gap-5">
                <section>
                    <div class="eyebrow mb-2">Dźwięk</div>
                    <div class="flex flex-col gap-3">
                        <div>
                            <div class="flex justify-between items-center mb-1">
                                <label for="musicVolume" class="text-sm font-semibold text-ink">
                                    Muzyka <span class="font-normal text-ink-muted tabular-nums">— {isMusicMuted() ? 'wyciszona' : `${musicVolume()}%`}</span>
                                </label>
                                <button onClick={() => setIsMusicMuted(!isMusicMuted())} class="btn btn-secondary btn-icon" aria-label={isMusicMuted() ? "Włącz muzykę" : "Wycisz muzykę"} title={isMusicMuted() ? "Włącz muzykę" : "Wycisz muzykę"}>
                                    {isMusicMuted() ? <FaVolumeMute /> : <FaVolumeUp />}
                                </button>
                            </div>
                            <input type="range" id="musicVolume" min="0" max="100" value={musicVolume()} onInput={(e) => setMusicVolume(parseInt(e.target.value, 10))} class="range" disabled={isMusicMuted()} />
                        </div>
                        <div>
                            <div class="flex justify-between items-center mb-1">
                                <label for="soundVolume" class="text-sm font-semibold text-ink">
                                    Efekty <span class="font-normal text-ink-muted tabular-nums">— {isSoundMuted() ? 'wyciszone' : `${soundVolume()}%`}</span>
                                </label>
                                <button onClick={() => setIsSoundMuted(!isSoundMuted())} class="btn btn-secondary btn-icon" aria-label={isSoundMuted() ? "Włącz dźwięki" : "Wycisz dźwięki"} title={isSoundMuted() ? "Włącz dźwięki" : "Wycisz dźwięki"}>
                                    {isSoundMuted() ? <FaVolumeMute /> : <FaVolumeUp />}
                                </button>
                            </div>
                            <input
                                type="range" id="soundVolume" min="0" max="100" value={soundVolume()}
                                onInput={(e) => setSoundVolume(parseInt(e.target.value, 10))}
                                class="range"
                                disabled={isSoundMuted()}
                            />
                        </div>
                    </div>
                </section>

                <hr class="rule" />

                <section>
                    <div class="eyebrow mb-2">Karty</div>
                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <label for="cardSize" class="block text-sm font-semibold text-ink mb-1">Rozmiar</label>
                            <select
                                id="cardSize"
                                class="field cursor-pointer py-2"
                                value={cardSize()}
                                onChange={(e) => setCardSize(e.target.value)}
                            >
                                <option value={'xs'}>XS</option>
                                <option value={'s'}>S</option>
                                <option value={'m'}>M</option>
                                <option value={'l'}>L</option>
                                <option value={'xl'}>XL</option>
                                <option value={'xxl'}>XXL</option>
                                <option value={'xxxl'}>XXXL</option>
                            </select>
                        </div>
                        <div>
                            <label for="deckSkin" class="block text-sm font-semibold text-ink mb-1">Talia</label>
                            <select
                                id="deckSkin"
                                class="field cursor-pointer py-2"
                                value={selectedDeckSkin()}
                                onChange={(e) => {
                                    setSelectedDeckSkin(e.target.value);
                                    setCookie(deckSkinCookieName, e.target.value, 365);
                                }}
                            >
                                {availableDeckSkins().map((skin) => (
                                    <option value={skin}>{skin}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div class="mt-3">
                        <label for="skinCode" class="block text-sm font-semibold text-ink mb-1">Kod skórki</label>
                        <div class="flex gap-2">
                            <input
                                id="skinCode"
                                type="text"
                                value={skinCodeInput()}
                                onInput={(e) => setSkinCodeInput(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        void handleUnlockSkin();
                                    }
                                }}
                                placeholder="Wpisz kod"
                                class="field py-2 flex-1"
                                autocomplete="off"
                            />
                            <button
                                type="button"
                                onClick={() => void handleUnlockSkin()}
                                disabled={unlockBusy() || !skinCodeInput().trim()}
                                class="btn btn-secondary btn-sm"
                            >
                                Aktywuj
                            </button>
                        </div>
                        {skinCodeMessage() && (
                            <p class={`mt-1 text-xs ${skinCodeError() ? 'text-wine' : 'text-felt-600'}`}>
                                {skinCodeMessage()}
                            </p>
                        )}
                    </div>

                    <div class="mt-3">
                        <span class="block text-sm font-semibold text-ink mb-1">
                            Kolejność kolorów <span class="font-normal text-ink-muted">— od lewej</span>
                        </span>
                        <div class="flex items-center justify-between gap-1">
                            {cardSort().suitOrder.map((suit, index) => {
                                const isRed = suit === 3 || suit === 4;
                                return (
                                    <div class="flex flex-1 items-center justify-center gap-0.5">
                                        <button
                                            type="button"
                                            onClick={() => moveSuit(index, -1)}
                                            disabled={index === 0}
                                            class="cursor-pointer p-1 text-ink-muted hover:text-ink disabled:opacity-30 disabled:cursor-not-allowed"
                                            aria-label="Przesuń w lewo"
                                        >
                                            <FaChevronLeft size={12} />
                                        </button>
                                        <span class={`text-2xl leading-none select-none ${isRed ? 'text-wine' : 'text-ink'}`}>
                                            {SUIT_ICONS[suit]}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => moveSuit(index, 1)}
                                            disabled={index === cardSort().suitOrder.length - 1}
                                            class="cursor-pointer p-1 text-ink-muted hover:text-ink disabled:opacity-30 disabled:cursor-not-allowed"
                                            aria-label="Przesuń w prawo"
                                        >
                                            <FaChevronRight size={12} />
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div class="mt-3 flex items-center justify-between gap-3">
                        <span class="text-sm font-semibold text-ink">W kolorze</span>
                        <div class="seg" role="group" aria-label="Kolejność w kolorze">
                            <button type="button" class="seg-item" aria-pressed={!cardSort().rankAsc} onClick={() => setCardSort((prev) => ({ ...prev, rankAsc: false }))}>
                                As → 9
                            </button>
                            <button type="button" class="seg-item" aria-pressed={cardSort().rankAsc} onClick={() => setCardSort((prev) => ({ ...prev, rankAsc: true }))}>
                                9 → As
                            </button>
                        </div>
                    </div>

                    <label class="mt-3 flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer">
                        <input
                            type="checkbox"
                            class="check"
                            checked={cardSort().trumpFirst}
                            onChange={(e) => setCardSort((prev) => ({ ...prev, trumpFirst: e.target.checked }))}
                        />
                        Atut na początku
                    </label>
                </section>

                <hr class="rule" />

                <section>
                    <div class="flex items-center gap-3 mb-2">
                        <Avatar avatar={avatar()} seed={avatar()} size="md" />
                        <div>
                            <div class="eyebrow">Awatar</div>
                            <p class="text-xs text-ink-muted">Zmiana będzie widoczna od następnego pokoju.</p>
                        </div>
                    </div>
                    <AvatarPicker value={avatar()} onChange={setSelectedAvatar} />
                </section>

                <p class="text-xs text-ink-muted break-all">
                    ID gracza: <span class="font-mono">{playerId() ?? "—"}</span>
                </p>
            </div>
        </FloatingWindow>
    )}</>;
};

export default Options;