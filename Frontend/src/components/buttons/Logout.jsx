import { useUser } from "../../context/userContext";
import { useNavigate } from "react-router-dom";
import { IoLogOutOutline } from "react-icons/io5";

const Logout = () => {
  const { logoutUser } = useUser();
  const navigate = useNavigate();

  const handleLogout = () => {
    logoutUser();
    navigate("/login");
  };

  return (
    <button
      onClick={handleLogout}
      className="flex w-full items-center space-x-2 px-4 py-2 text-left text-sm text-text-primary hover:bg-neutral-bg-100 dark:text-dark-text-primary dark:hover:bg-dark-bg-200"
      title="Logout"
    >
      <IoLogOutOutline className="h-5 w-5" />
      <span>Logout</span>
    </button>
  );
};

export default Logout;
