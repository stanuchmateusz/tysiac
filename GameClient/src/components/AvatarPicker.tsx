import { AVATARS, avatarUrl } from "../utils/Avatars";
import MusicService from "../services/MusicService";

type AvatarPickerProps = {
    value: string;
    onChange: (id: string) => void;
};

const AvatarPicker = ({ value, onChange }: AvatarPickerProps) => (
    <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5" role="radiogroup" aria-label="Wybór awatara">
        {AVATARS.map(a => {
            const active = a.id === value;
            return (
                <button
                    key={a.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    title={a.label}
                    onClick={() => {
                        MusicService.playClick();
                        onChange(a.id);
                    }}
                    className={`aspect-square rounded-full flex items-center justify-center cursor-pointer transition-all border-2 ${active
                        ? "border-felt-600 bg-felt-500/15 scale-105"
                        : "border-transparent hover:border-paper-edge hover:bg-paper-3"
                        }`}
                >
                    <img src={avatarUrl(a.id)} alt={a.label} className="w-4/5 h-4/5" draggable={false} />
                </button>
            );
        })}
    </div>
);

export default AvatarPicker;
