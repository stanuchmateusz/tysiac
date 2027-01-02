import { getCookie, musicMutedCookieName, musicVolumeCookieName, soundMutedCookieName, soundVolumeCookieName } from "../utils/Cookies";

const assetsPath = import.meta.env.VITE_ASSETS_PATH || "/assets/";
export const SOUNDS_PATH = `${assetsPath}sounds/`;

const DEFAULT_MUSIC_VOLUME = 0.2;
const DEFAULT_SOUND_VOLUME = 0.5;

/** Set by a click or a key press: browsers stay silent until then. */
let context: AudioContext | null = null;

const cookieVolume = (name: string, fallback: number): number => {
    const saved = parseInt(getCookie(name) ?? "", 10);
    return Number.isNaN(saved) ? fallback : saved / 100;
};

const soundVolume = () =>
    getCookie(soundMutedCookieName) === "true" ? 0 : cookieVolume(soundVolumeCookieName, DEFAULT_SOUND_VOLUME);

/** A short effect, decoded once and played without delay. */
class Effect {
    private buffer: Promise<AudioBuffer> | null = null;
    private playing: AudioBufferSourceNode | null = null;
    private readonly file: string;

    constructor(file: string) {
        this.file = file;
    }

    load(context: AudioContext) {
        this.buffer ??= fetch(SOUNDS_PATH + this.file)
            .then((response) => response.arrayBuffer())
            .then((data) => context.decodeAudioData(data));
        this.buffer.catch(() => (this.buffer = null));
        return this.buffer;
    }

    get isPlaying() {
        return this.playing !== null;
    }

    stop() {
        this.playing?.stop();
        this.playing = null;
    }

    play() {
        const volume = soundVolume();
        if (!context || context.state !== "running" || volume === 0) return;
        const target = context;
        this.load(target)
            .then((buffer) => {
                const source = target.createBufferSource();
                const gain = target.createGain();
                gain.gain.value = volume;
                source.buffer = buffer;
                source.connect(gain).connect(target.destination);
                source.onended = () => {
                    if (this.playing === source) this.playing = null;
                };
                this.playing = source;
                source.start();
            })
            .catch((error) => console.warn("Cannot play a sound:", error));
    }
}

const bell = new Effect("bell.mp3");
const click = new Effect("click.mp3");
const placeCard = new Effect("place_card.mp3");
const shuffle = new Effect("shuffle.mp3");
const slide = new Effect("card_slide.mp3");
const meld = new Effect("meld.mp3");

/** Background music is streamed, and only when it can be heard. */
let music: HTMLAudioElement | null = null;
let musicGain: GainNode | null = null;
let musicVolume: number | null = null;
let musicWanted = false;

const currentMusicVolume = () =>
    musicVolume ??
    (getCookie(musicMutedCookieName) === "true" ? 0 : cookieVolume(musicVolumeCookieName, DEFAULT_MUSIC_VOLUME));

const startMusic = () => {
    if (!context || !musicWanted || currentMusicVolume() === 0) return;
    if (!music) {
        music = new Audio();
        // Safari before 18.4 cannot play Opus in an Ogg file.
        const opus = music.canPlayType('audio/ogg; codecs="opus"');
        music.src = SOUNDS_PATH + (opus ? "background.ogg" : "background.m4a");
        music.loop = true;
        // iPhones ignore the element's own volume, so it goes through a gain node.
        musicGain = context.createGain();
        context.createMediaElementSource(music).connect(musicGain).connect(context.destination);
    }
    musicGain!.gain.value = currentMusicVolume();
    if (music.paused) music.play().catch((error) => console.warn("Cannot play music:", error));
};

const unlock = () => {
    if (!context) {
        context = new AudioContext();
        for (const effect of [bell, click, placeCard, meld, shuffle, slide]) effect.load(context).catch(() => undefined);
    }
    if (context.state !== "running") void context.resume().catch(() => undefined);
    startMusic();
};
for (const event of ["pointerdown", "touchend", "keydown"]) {
    window.addEventListener(event, unlock, { capture: true, passive: true });
}

const MusicService = {
    playBackgroundMusic() {
        musicWanted = true;
        startMusic();
    },
    stopBackgroundMusic() {
        musicWanted = false;
        if (music) {
            music.pause();
            music.currentTime = 0;
        }
    },
    setBackgroundMusicVolume(volumePercent: number) {
        musicVolume = volumePercent / 100;
        if (musicVolume === 0) music?.pause();
        else startMusic();
    },
    playBell() {
        bell.stop();
        bell.play();
    },
    playClick: () => click.play(),
    playPlaceCard() {
        if (!placeCard.isPlaying) placeCard.play();
    },
    playShuffle: () => shuffle.play(),
    playCardSlide: () => slide.play(),
    playMeld: () => meld.play(),
};
export default MusicService;
