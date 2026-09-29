import { IoSettingsSharp } from "react-icons/io5";

const OptionsButton = ({ showOptions }: { showOptions: () => void }) => {
    return <div className="fixed bottom-4 right-4 z-50" >
        <button
            onClick={showOptions}
            className="btn btn-ghost btn-icon rounded-full w-11 h-11 shadow-lg"
            aria-label="Ustawienia"
            title="Ustawienia"
        >
            <IoSettingsSharp size={20} />
        </button>
    </div>
}
export default OptionsButton;
