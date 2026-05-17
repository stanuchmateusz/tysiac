import { useEffect, useRef } from "react";
import type { ChatMessage } from "../../pages/Models";

interface ChatBoxProps {
    showChat: boolean;
    chatMessages: ChatMessage[];
    message: string;
    setMessage: (msg: string) => void;
    handleKeyPress: (e: React.KeyboardEvent) => void;
    sendMessage: () => void;
    setShowChat: (show: boolean) => void;
    setHasNewMessage: (has: boolean) => void;
}

const ChatBox: React.FC<ChatBoxProps> = ({
    showChat,
    chatMessages,
    message,
    setMessage,
    handleKeyPress,
    sendMessage,
    setShowChat,
    setHasNewMessage
}) => {
    const messagesEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (messagesEndRef.current) {
            messagesEndRef.current.scrollIntoView({
                behavior: "smooth",
                block: "nearest"
            });
        }
    }, [chatMessages, showChat]);

    return (
        <div className={`absolute left-0 top-0 ml-4 mt-4 w-80 max-w-xs backdrop-blur-md bg-slate-900/60 border border-slate-600/50 rounded-2xl shadow-xl p-4 z-20 transition-all duration-300 ${showChat ? '' : 'opacity-0 pointer-events-none'}`}
            style={{ minHeight: '340px' }}>
            <div className="flex items-center justify-between mb-2">
                <h2 className="text-xl font-semibold text-white">Chat</h2>
                <button
                    className="text-cyan-400 hover:text-cyan-200 transition-colors cursor-pointer text-lg"
                    onClick={() => {
                        setShowChat(false);
                        setHasNewMessage(false);
                    }}
                    title="Zamknij chat"
                >
                    ✕
                </button>
            </div>
            <div className="flex-1 overflow-y-auto backdrop-blur-sm bg-slate-800/40 rounded-lg p-3 mb-2 border border-slate-600/30" style={{ maxHeight: '280px' }}>
                {chatMessages.map((msg, idx) => (
                    <div key={idx} className="mb-2">
                        <span className="font-bold text-cyan-300">{msg.nickname}:</span> <span className="text-slate-200">{msg.message}</span>
                    </div>
                ))}
                <div ref={messagesEndRef} />
            </div>
            <div className="flex gap-2 mt-2">
                <input
                    type="text"
                    placeholder="Wiadomość..."
                    className="w-full p-2 border border-slate-600/50 rounded bg-slate-700/40 backdrop-blur-sm text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                    value={message}
                    onChange={e => setMessage(e.target.value)}
                    onKeyDown={handleKeyPress}
                />
                <button
                    className="btn-glass-primary btn-glass-sm px-3"
                    onClick={sendMessage}
                    title="Wyślij wiadomość"
                >
                    ➤
                </button>
            </div>
        </div>
    );
};

export default ChatBox;