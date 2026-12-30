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
    class?: string;
};

const Avatar = (props: AvatarProps) => {
    const isUrl = () => typeof props.avatar === "string" && (props.avatar.startsWith("http://") || props.avatar.startsWith("https://") || props.avatar.startsWith("/"));

    const id = () => resolveAvatar(props.avatar, props.seed);
    const label = () => AVATARS.find(a => a.id === id())?.label ?? "";
    return <>{isUrl() ? (
            <span class={`avatar ${SIZES[(props.size ?? "md")]} ${(props.class ?? "")} overflow-hidden rounded-full inline-flex items-center justify-center`}>
                <img src={props.avatar ?? ""} alt="" draggable={false} class="w-full h-full object-cover rounded-full" />
            </span>
        ) : (
        <span class={`avatar ${SIZES[(props.size ?? "md")]} ${(props.class ?? "")}`} title={label()}>
            <img src={avatarUrl(id())} alt={label()} draggable={false} />
        </span>
    )}</>;
};

export default Avatar;
