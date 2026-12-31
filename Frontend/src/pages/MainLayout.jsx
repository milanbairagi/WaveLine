import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ACCESS_TOKEN } from "../constants";
import ChatList from "../components/ChatList";
import ChatMessages from "../components/ChatMessages";
import { useUser } from "../context/userContext";
import { useWebSocket } from "../hooks/useWebSocket";
import Logout from "../components/buttons/Logout";
import NewChatButton from "../components/buttons/NewChatButton";
import SearchListDropDown from "../components/SearchListDropDown";
import ThemeToggleButton from "../components/buttons/ThemeToggleButton";
import ClickAwayListener from "../components/common/ClickAwayListener";
import CallOverlay from "../components/CallOverlay";
import { useWebRTC } from "../hooks/useWebRTC";
import api from "../api";
import { IoPersonOutline, IoPersonCircleOutline } from "react-icons/io5";
import logoWithName from "../assets/logowithname.png";
import Logo from "../assets/Logo.svg?react";

const MainLayout = () => {
  const { chatId } = useParams();
  const { user } = useUser();

  const navigate = useNavigate();

  const socketURL = import.meta.env.VITE_SOCKET_URL || "ws://localhost:8000";

  const {
    connect,
    disconnect,
    sendMessage,
    isConnected,
    messages,
    setMessages,
    seenMessageIds,
    setSeenMessageIds,
    sendSeenMessageFlag,
    presence,
    typingUsers,
    sendTypingStatus,
    socketRef,
  } = useWebSocket(`${socketURL}/chats/message/`);
  const call = useWebRTC(socketRef, isConnected);

  // Chats Lists
  const [chats, setChats] = useState([]);
  const [loadingChats, setLoadingChats] = useState(true);

  // Chats dropdown when clicking on New Chat button
  const [searchDropDownOn, setSearchDropDownOn] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchedUser, setSearchedUser] = useState([]);

  const [wsCurrentChatMessages, setWsCurrentChatMessages] = useState([]);

  // Get user IDs from all chats
  const userIdsInChats = useMemo(
    () =>
      chats.flatMap((chat) =>
        chat.participants_detail.map((participant) => participant.id),
      ),
    [chats],
  );

  useEffect(() => {
    const fetchChats = async () => {
      try {
        const response = await api.get("/chats/");
        const data = response.data;
        setChats(data);
      } catch (error) {
        console.error("Error fetching chats:", error);
      } finally {
        setLoadingChats(false);
      }
    };

    fetchChats();
  }, []);

  useEffect(() => {
    if (searchTerm === "") {
      setSearchedUser([]);
      return;
    }

    const fetchUsers = async () => {
      // Fetch users based on search term
      const response = await api.get(`/accounts/?search=${searchTerm}`);
      const data = response.data.filter(
        (user) => !userIdsInChats.includes(user.id),
      );
      setSearchedUser(data);
    };

    fetchUsers();
  }, [searchTerm, userIdsInChats]);

  useEffect(() => {
    if (user?.id) {
      const token = localStorage.getItem(ACCESS_TOKEN);
      if (token) {
        connect(token);
      }
    }

    return () => {
      disconnect();
    };
  }, [user?.id, connect, disconnect]);

  // Handle incoming messages from WebSocket
  useEffect(() => {
    if (messages.length > 0) {
      if (
        messages.some(
          (message) => !chats.some((chat) => chat.id === message.chat),
        )
      ) {
        api
          .get("/chats/")
          .then((response) => setChats(response.data))
          .catch((error) => console.error("Error refreshing chats:", error));
      }

      messages.forEach((message) => {
        if (chatId && message.chat === parseInt(chatId)) {
          setWsCurrentChatMessages((prev) => [...prev, message]);
        }

        setChats((prevChats) =>
          prevChats.map((chat) =>
            chat.id === message.chat
              ? {
                  ...chat,
                  last_message: message,
                }
              : chat,
          ),
        );
      });

      setMessages([]); // Clear messages after processing
    }
  }, [messages, chats, chatId, setMessages, setChats]);

  // Change last_message to seen in chat list when user is in the chat and receives a new message
  useEffect(() => {
    if (chatId || wsCurrentChatMessages.length > 0) {
      setChats((prev) =>
        prev.map((chat) =>
          chat.id === parseInt(chatId)
            ? {
                ...chat,
                last_message: {
                  ...chat.last_message,
                  status: "seen",
                },
              }
            : chat,
        ),
      );
    }
  }, [wsCurrentChatMessages, chatId]);

  const updateSearchTerm = (term) => {
    setSearchTerm(term);
  };

  const clearWsCurrentChatMessages = () => {
    setWsCurrentChatMessages([]);
  };

  const callChat = chats.find((chat) => chat.id === call.activeChatId);
  const callParticipant = callChat?.participants_detail?.find(
    (participant) => participant.id !== user?.id,
  );

  // handle user selection in searched users card
  const handleSelectUser = async (user_id) => {
    /* Create a new chat with the selected user */
    const data = { participants: user_id };
    try {
      const response = await api.post("chats/", data);
      setChats((prev) => [...prev, response.data]);

      setSearchDropDownOn(false);
      navigate(`/chat/${response.data.id}`);
    } catch (error) {
      if (error.response && error.response.status === 400) {
        console.warn(
          "Chat may already exist or invalid request:",
          error.response.data,
        );
      } else {
        console.error("Error creating chat:", error.message || error);
      }
    }
  };

  return (
    <div className="flex-col h-dvh bg-linear-to-br from-neutral-bg-100 to-neutral-bg-300 dark:from-dark-bg-50 dark:to-dark-bg-100 flex">
      {(call.incomingOffer || call.activeChatId !== null) && (
        <CallOverlay
          incomingOffer={call.incomingOffer}
          callerName={callParticipant?.username}
          callMediaType={call.callMediaType}
          callStatus={call.callStatus}
          callError={call.callError}
          localStream={call.localStream}
          remoteStream={call.remoteStream}
          isMuted={call.isMuted}
          isCameraEnabled={call.isCameraEnabled}
          answerCall={call.answerCall}
          rejectCall={call.rejectCall}
          endCall={call.endCall}
          toggleMute={call.toggleMute}
          toggleCamera={call.toggleCamera}
          onError={(error) => {
            console.error("Unable to answer incoming call:", error);
            call.setCallError(error instanceof Error ? error.message : "Unable to answer the call.");
          }}
        />
      )}
      {call.callError &&
        !call.incomingOffer &&
        call.activeChatId === null && (
          <div
            role="alert"
            className="fixed bottom-4 left-1/2 z-50 flex max-w-lg -translate-x-1/2 items-center gap-4 rounded-xl bg-red-700 px-4 py-3 text-sm text-white shadow-xl"
          >
            <span>{call.callError}</span>
            <button
              type="button"
              onClick={() => call.setCallError("")}
              aria-label="Dismiss call error"
              className="rounded px-2 py-1 font-semibold hover:bg-white/15"
            >
              Dismiss
            </button>
          </div>
        )}
      {/* <div> */}
      {/*   {isConnected ? "Connected to WebSocket" : "Disconnected from WebSocket"} */}
      {/* </div> */}
      {/* Header */}
      <div
        className={`${chatId ? "hidden sm:block" : "block"}  bg-neutral-bg-50 dark:bg-dark-bg-100 border-b border-neutral-bg-400 dark:border-dark-bg-300 shadow-sm`}
      >
        <div className="px-4 py-4">
          <div className="justify-between flex items-center">
            {/* Brand & Welcome */}
            <div className="flex items-center space-x-4">
              <img src={logoWithName} alt="WaveLine" className="w-32 h-auto" />
              {user && (
                <div className="text-text-secondary hidden sm:flex items-center space-x-2 dark:text-dark-text-secondary">
                  <IoPersonOutline className="w-5 h-5" />
                  <span className="text-lg">Welcome, {user.username}!</span>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="relative flex items-center space-x-3">
              {searchDropDownOn && (
                <ClickAwayListener
                  onClickAway={() => setSearchDropDownOn(false)}
                >
                  <div className="top-16 absolute right-4">
                    <SearchListDropDown
                      users={searchedUser}
                      updateSearchTerm={updateSearchTerm}
                      handleClick={handleSelectUser}
                    />
                  </div>
                </ClickAwayListener>
              )}
              <NewChatButton
                handleClick={() => setSearchDropDownOn(!searchDropDownOn)}
              />
              <ClickAwayListener onClickAway={() => setProfileMenuOpen(false)}>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setProfileMenuOpen((open) => !open)}
                    aria-label="Open profile menu"
                    aria-expanded={profileMenuOpen}
                    className="flex items-center justify-center rounded-xl border border-neutral-bg-300 bg-neutral-bg-200 p-2 text-text-primary transition-colors hover:bg-neutral-bg-300 dark:border-dark-bg-300 dark:bg-dark-bg-200 dark:text-dark-text-primary dark:hover:bg-dark-bg-300"
                  >
                    <IoPersonCircleOutline className="h-6 w-6" />
                  </button>
                  {profileMenuOpen && (
                    <div className="absolute right-0 top-full z-20 mt-2 w-44 overflow-hidden rounded-xl border border-neutral-bg-300 bg-neutral-bg-50 py-1 shadow-lg dark:border-dark-bg-300 dark:bg-dark-bg-100">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          navigate("/profile");
                        }}
                        className="w-full px-4 py-2 text-left text-sm text-text-primary hover:bg-neutral-bg-100 dark:text-dark-text-primary dark:hover:bg-dark-bg-200"
                      >
                        Profile
                      </button>
                      <Logout />
                    </div>
                  )}
                </div>
              </ClickAwayListener>
              <ThemeToggleButton />
            </div>
          </div>

          {/* Mobile Welcome */}
          {/* View only on ChatList Page */}
          {user && !chatId && (
            <div className="mt-4 text-text-secondary sm:hidden flex items-center space-x-2 dark:text-dark-text-secondary">
              <IoPersonOutline className="w-5 h-5" />
              <span>Welcome, {user.username}!</span>
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-hidden flex">
        {/* Sidebar */}
        <aside
          className={`w-full sm:w-80 ${chatId ? "hidden sm:block" : "block"} border-r border-neutral-bg-300 dark:border-dark-bg-300 bg-neutral-bg-50 dark:bg-dark-bg-100 overflow-y-auto`}
        >
          <ChatList chats={chats} loading={loadingChats} presence={presence} />
        </aside>

        {/* Chat Area */}
        <main
          className={`${chatId ? "flex" : "hidden"} sm:flex flex-1 flex-col bg-neutral-bg-200 dark:bg-dark-bg-200`}
        >
          {!chatId ? (
            <div className="flex-1 justify-center flex items-center">
              <div className="text-center">
                <div className="mb-6 w-20 h-20 bg-linear-to-br rounded-full justify-center mx-auto from-primary-100 to-primary-200 dark:from-dark-bg-200 dark:to-dark-bg-300 flex items-center">
                  <Logo className="mt-1 w-14 mr-2" />
                </div>
                <h3 className="mb-2 text-xl font-semibold text-text-primary dark:text-dark-text-primary">
                  Select a chat to start messaging
                </h3>
                <p className="text-text-secondary dark:text-dark-text-secondary">
                  Choose a conversation from the sidebar to view messages
                </p>
              </div>
            </div>
          ) : (
            <ChatMessages
              chatId={chatId}
              sendMessage={sendMessage}
              isConnected={isConnected}
              wsMessages={wsCurrentChatMessages}
              clearWsMessage={clearWsCurrentChatMessages}
              seenMessageIds={seenMessageIds}
              setSeenMessageIds={setSeenMessageIds}
              sendSeenMessageFlag={sendSeenMessageFlag}
              presence={presence}
              typingUsers={typingUsers}
              sendTypingStatus={sendTypingStatus}
              startCall={call.startCall}
              callDisabled={!isConnected || call.activeChatId !== null}
            />
          )}
        </main>
      </div>
    </div>
  );
};

export default MainLayout;
