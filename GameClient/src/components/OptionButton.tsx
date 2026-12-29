import { IoSettingsSharp } from "./icons";

const OptionsButton = (props: { showOptions: () => void }) => {
    return <div class="fixed bottom-4 right-4 z-50" >
        <button
            onClick={props.showOptions}
            class="btn btn-ghost btn-icon rounded-full w-11 h-11 shadow-lg"
            aria-label="Ustawienia"
            title="Ustawienia"
        >
            <IoSettingsSharp size={20} />
        </button>
    </div>
}
export default OptionsButton;
