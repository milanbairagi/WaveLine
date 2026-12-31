import { useNavigate } from "react-router-dom";
import { useUser } from "../context/userContext";
import Avatar from "./Avatar";
import { getPresenceLabel } from "../utils/presence";

const ChatCard = ({ chat, presence = [] }) => {
  const { user } = useUser();
  const navigate = useNavigate();

  const handleChatClick = () => {
    navigate(`/chat/${chat.id}`);
  };

  const otherParticipant =
    chat.participants_detail[0].id === user.id
      ? chat.participants_detail[1]
      : chat.participants_detail[0];
  const otherPresence =
    presence.find((entry) => entry.user_id === otherParticipant.id) ||
    otherParticipant;

  const isLastMessageSeen = () => {
    if (
      chat?.last_message?.sender === user.id ||
      (chat?.last_message?.sender !== user.id &&
        chat?.last_message?.status === "seen")
    ) {
      return true; // Message is seen
    }
    return false; // Message is unseen
  };

  return (
    <div
      className="p-4 mb-3 bg-neutral-bg-100 border border-neutral-bg-400 rounded-xl dark:bg-dark-bg-100 dark:border-dark-bg-300 cursor-pointer transition-all duration-200 hover:bg-neutral-bg-200 dark:hover:bg-dark-bg-200 hover:shadow-lg hover:border-primary-300 dark:hover:border-primary-500 group"
      onClick={handleChatClick}
    >
      <div className="flex items-center space-x-4">
        {/* Avatar */}
        <div className="relative">
          <Avatar name={otherParticipant?.username} style={"w-12 h-12"} />
          <div
            className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-neutral-bg-100 dark:border-dark-bg-100 ${
              otherPresence.is_online
                ? "bg-secondary-500"
                : "bg-text-tertiary dark:bg-dark-text-tertiary"
            }`}
          />
        </div>

        {/* Chat Info */}
        <div className="flex-1 min-w-0">
          <h3 className="text-lg font-semibold text-text-primary dark:text-dark-text-primary truncate group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors duration-200">
            {otherParticipant.username}
          </h3>
          <p className="text-xs text-text-secondary dark:text-dark-text-secondary truncate">
            {getPresenceLabel(otherPresence)}
          </p>
          <p
            className={`text-sm mt-1 truncate
            ${
              isLastMessageSeen()
                ? "font-normal text-gray-500 dark:text-gray-400" // seen message style
                : "font-semibold text-primary-600 dark:text-primary-400" // unseen message style
            }`}
          >
            {chat.last_message
              ? chat.last_message.content
              : "No messages yet. Say hi!"}
          </p>
        </div>
      </div>
    </div>
  );
};

export default ChatCard;
