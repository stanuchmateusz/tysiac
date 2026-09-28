import React, { useState, useEffect } from 'react';
import { FaVolumeUp, FaVolumeMute, FaChevronLeft, FaChevronRight } from 'react-icons/fa';
import { cardSizeCookieName, cardSortCookieName, deckSkinCookieName, getCookie, musicMutedCookieName, musicVolumeCookieName, setCookie, soundMutedCookieName, soundVolumeCookieName, userIdCookieName } from '../utils/Cookies';
import MusicService from '../services/MusicService';
import getAvailableDeckSkins from '../services/CustomsService';
import FloatingWindow from './FloatingWindow';
import Avatar from './Avatar';
import AvatarPicker from './AvatarPicker';
import { useSelectedAvatar } from '../utils/Avatars';
import { parseCardSort, serializeCardSort, SUIT_ICONS } from '../utils/CardUtils';

interface OptionsProps {
    isOpen: boolean;
    onClose: () => void;
}

const Options: React.FC<OptionsProps> = ({ isOpen, onClose }) => {

    const [musicVolume, setMusicVolume] = useState<number>(() => {
        const savedMusicVolume = getCookie(musicVolumeCookieName);
        return savedMusicVolume ? parseInt(savedMusicVolume, 10) : 10; // Default 10%
    });
    const [soundVolume, setSoundVolume] = useState<number>(() => {
        const savedSoundVolume = getCookie(soundVolumeCookieName);
        return savedSoundVolume ? parseInt(savedSoundVolume, 10) : 50; // Default 50%
    });
    const [availableDeckSkins, setAvailableDeckSkins] = useState<string[]>([]);

    useEffect(() => {
        getAvailableDeckSkins()
            .then(skins => {
                (skins as string[]).push('default');
                setAvailableDeckSkins(skins);
            })
            .catch(error => {
                console.error('Error fetching deck skins:', error);
            });
    }, []);

    const [isMusicMuted, setIsMusicMuted] = useState<boolean>(() => {
        const savedMuteState = getCookie(musicMutedCookieName);
        return savedMuteState === "true";
    });
    const [isSoundMuted, setIsSoundMuted] = useState<boolean>(() => {
        const savedMuteState = getCookie(soundMutedCookieName);
        return savedMuteState === "true";
    });

    const [playerId, setPlayerId] = useState<string | null>(null);
    const [avatar, setAvatar] = useSelectedAvatar();
    const [cardSize, setCardSize] = useState<string>(getCookie(cardSizeCookieName) ?? "m"); // Default card size
    const [cardSort, setCardSort] = useState(() => parseCardSort(getCookie(cardSortCookieName)));

    useEffect(() => {
        setCookie(cardSizeCookieName, cardSize.toString(), 365);
    }, [cardSize]);

    useEffect(() => {
        setCookie(cardSortCookieName, serializeCardSort(cardSort), 365);
    }, [cardSort]);

    useEffect(() => {
        setCookie(musicVolumeCookieName, musicVolume.toString(), 365);
        if (!isMusicMuted) {
            MusicService.setBackgroundMusicVolume(musicVolume);
        }
    }, [musicVolume, isMusicMuted]);

    useEffect(() => {
        setCookie(soundVolumeCookieName, soundVolume.toString(), 365);
        if (!isSoundMuted) {
            MusicService.setEffectsVolume(soundVolume);
        }
    }, [soundVolume, isSoundMuted]);


    useEffect(() => {
        setCookie(musicMutedCookieName, isMusicMuted.toString(), 365);
        MusicService.setBackgroundMusicVolume(isMusicMuted ? 0 : musicVolume);
    }, [isMusicMuted, musicVolume]);


    useEffect(() => {
        setCookie(soundMutedCookieName, isSoundMuted.toString(), 365);
        MusicService.setEffectsVolume(isSoundMuted ? 0 : soundVolume);
    }, [isSoundMuted, soundVolume]);


    useEffect(() => {
        const localId = getCookie(userIdCookieName);
        if (localId) setPlayerId(localId);
    }, []);

    const moveSuit = (index: number, direction: -1 | 1) => {
        const target = index + direction;
        if (target < 0 || target >= cardSort.suitOrder.length) return;
        setCardSort((prev) => {
            const suitOrder = [...prev.suitOrder];
            const [moved] = suitOrder.splice(index, 1);
            suitOrder.splice(target, 0, moved);
            return { ...prev, suitOrder };
        });
    };

    if (!isOpen) return null;

    return (
        <FloatingWindow title="Ustawienia" onClose={onClose} storageKey="options" anchor="top-right" width={380}>
            <div className="flex flex-col gap-5">
                <section>
                    <div className="eyebrow mb-2">Dźwięk</div>
                    <div className="flex flex-col gap-3">
                        <div>
                            <div className="flex justify-between items-center mb-1">
                                <label htmlFor="musicVolume" className="text-sm font-semibold text-ink">
                                    Muzyka <span className="font-normal text-ink-muted tabular-nums">— {isMusicMuted ? 'wyciszona' : `${musicVolume}%`}</span>
                                </label>
                                <button onClick={() => setIsMusicMuted(!isMusicMuted)} className="btn btn-secondary btn-icon" aria-label={isMusicMuted ? "Włącz muzykę" : "Wycisz muzykę"} title={isMusicMuted ? "Włącz muzykę" : "Wycisz muzykę"}>
                                    {isMusicMuted ? <FaVolumeMute /> : <FaVolumeUp />}
                                </button>
                            </div>
                            <input type="range" id="musicVolume" min="0" max="100" value={musicVolume} onChange={(e) => setMusicVolume(parseInt(e.target.value, 10))} className="range" disabled={isMusicMuted} />
                        </div>
                        <div>
                            <div className="flex justify-between items-center mb-1">
                                <label htmlFor="soundVolume" className="text-sm font-semibold text-ink">
                                    Efekty <span className="font-normal text-ink-muted tabular-nums">— {isSoundMuted ? 'wyciszone' : `${soundVolume}%`}</span>
                                </label>
                                <button onClick={() => setIsSoundMuted(!isSoundMuted)} className="btn btn-secondary btn-icon" aria-label={isSoundMuted ? "Włącz dźwięki" : "Wycisz dźwięki"} title={isSoundMuted ? "Włącz dźwięki" : "Wycisz dźwięki"}>
                                    {isSoundMuted ? <FaVolumeMute /> : <FaVolumeUp />}
                                </button>
                            </div>
                            <input
                                type="range" id="soundVolume" min="0" max="100" value={soundVolume}
                                onChange={(e) => setSoundVolume(parseInt(e.target.value, 10))}
                                className="range"
                                disabled={isSoundMuted}
                            />
                        </div>
                    </div>
                </section>

                <hr className="rule" />

                <section>
                    <div className="eyebrow mb-2">Karty</div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="cardSize" className="block text-sm font-semibold text-ink mb-1">Rozmiar</label>
                            <select
                                id="cardSize"
                                className="field cursor-pointer py-2"
                                defaultValue={cardSize}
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
                            <label htmlFor="deckSkin" className="block text-sm font-semibold text-ink mb-1">Talia</label>
                            <select
                                id="deckSkin"
                                className="field cursor-pointer py-2"
                                onChange={(e) => setCookie(deckSkinCookieName, e.target.value, 365)}
                                defaultValue={getCookie(deckSkinCookieName) || "default"}
                            >
                                {availableDeckSkins.map((skin) => (
                                    <option key={skin} value={skin}>{skin}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="mt-3">
                        <span className="block text-sm font-semibold text-ink mb-1">
                            Kolejność kolorów <span className="font-normal text-ink-muted">— od lewej</span>
                        </span>
                        <div className="flex items-center justify-between gap-1">
                            {cardSort.suitOrder.map((suit, index) => {
                                const isRed = suit === 3 || suit === 4;
                                return (
                                    <div key={suit} className="flex flex-1 items-center justify-center gap-0.5">
                                        <button
                                            type="button"
                                            onClick={() => moveSuit(index, -1)}
                                            disabled={index === 0}
                                            className="cursor-pointer p-1 text-ink-muted hover:text-ink disabled:opacity-30 disabled:cursor-not-allowed"
                                            aria-label="Przesuń w lewo"
                                        >
                                            <FaChevronLeft size={12} />
                                        </button>
                                        <span className={`text-2xl leading-none select-none ${isRed ? 'text-wine' : 'text-ink'}`}>
                                            {SUIT_ICONS[suit]}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => moveSuit(index, 1)}
                                            disabled={index === cardSort.suitOrder.length - 1}
                                            className="cursor-pointer p-1 text-ink-muted hover:text-ink disabled:opacity-30 disabled:cursor-not-allowed"
                                            aria-label="Przesuń w prawo"
                                        >
                                            <FaChevronRight size={12} />
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-3">
                        <span className="text-sm font-semibold text-ink">W kolorze</span>
                        <div className="seg" role="group" aria-label="Kolejność w kolorze">
                            <button type="button" className="seg-item" aria-pressed={!cardSort.rankAsc} onClick={() => setCardSort((prev) => ({ ...prev, rankAsc: false }))}>
                                As → 9
                            </button>
                            <button type="button" className="seg-item" aria-pressed={cardSort.rankAsc} onClick={() => setCardSort((prev) => ({ ...prev, rankAsc: true }))}>
                                9 → As
                            </button>
                        </div>
                    </div>

                    <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer">
                        <input
                            type="checkbox"
                            className="check"
                            checked={cardSort.trumpFirst}
                            onChange={(e) => setCardSort((prev) => ({ ...prev, trumpFirst: e.target.checked }))}
                        />
                        Atut na początku
                    </label>
                </section>

                <hr className="rule" />

                <section>
                    <div className="flex items-center gap-3 mb-2">
                        <Avatar avatar={avatar} seed={avatar} size="md" />
                        <div>
                            <div className="eyebrow">Awatar</div>
                            <p className="text-xs text-ink-muted">Zmiana będzie widoczna od następnego pokoju.</p>
                        </div>
                    </div>
                    <AvatarPicker value={avatar} onChange={setAvatar} />
                </section>

                <p className="text-xs text-ink-muted break-all">
                    ID gracza: <span className="font-mono">{playerId ?? "—"}</span>
                </p>
            </div>
        </FloatingWindow>
    );
};

export default Options;