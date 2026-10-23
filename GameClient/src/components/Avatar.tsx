import { AVATARS, avatarUrl, resolveAvatar } from "../utils/Avatars";

const SIZES = {
    xs: "w-6 h-6",
    sm: "w-8 h-8",
    md: "w-10 h-10",
    lg: "w-14 h-14",
    xl: "w-20 h-20",
};

type AvatarProps = {
    avatar?: string | null;
    seed: string;
    size?: keyof typeof SIZES;
    className?: string;
};

const Avatar = ({ avatar, seed, size = "md", className = "" }: AvatarProps) => {
    const isUrl = typeof avatar === "string" && (avatar.startsWith("http://") || avatar.startsWith("https://") || avatar.startsWith("/"));
    if (isUrl) {
        return (
            <span className={`avatar ${SIZES[size]} ${className} overflow-hidden rounded-full inline-flex items-center justify-center`}>
                <img src={avatar} alt="" draggable={false} className="w-full h-full object-cover rounded-full" />
            </span>
        );
    }

    const id = resolveAvatar(avatar, seed);
    const label = AVATARS.find(a => a.id === id)?.label ?? "";
    return (
        <span className={`avatar ${SIZES[size]} ${className}`} title={label}>
            <img src={avatarUrl(id)} alt={label} draggable={false} />
        </span>
    );
};

export default Avatar;
