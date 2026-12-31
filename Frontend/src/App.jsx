import { useEffect, useState } from "react";
import { createBrowserRouter, RouterProvider } from "react-router-dom";

import MainLayout from "./pages/MainLayout";
import ChatMessages from "./components/ChatMessages";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Profile from "./pages/Profile";
import { UserProvider } from "./context/userContext";
import ProtectedRoute from "./ProtectedRoute";
import api from "./api";
import Logo from "./assets/Logo.svg?react";
import ThemeToggleButton from "./components/buttons/ThemeToggleButton";

let router = createBrowserRouter([
  {
    path: "/login",
    element: <Login />,
  },
  {
    path: "/register",
    element: <Register />,
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: "/",
        element: <MainLayout />,
      },
      {
        path: "/chat/:chatId",
        element: <MainLayout />,
      },
      {
        path: "/profile",
        element: <Profile />,
      },
    ],
  },
]);

function App() {
  const [backendReady, setBackendReady] = useState(false);
  const [takingLong, setTakingLong] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let retryTimeout;
    const longWaitTimeout = window.setTimeout(() => setTakingLong(true), 30000);

    const checkBackend = async () => {
      while (!controller.signal.aborted) {
        try {
          const response = await api.get("/health/", {
            timeout: 65000,
            skipAuth: true,
            signal: controller.signal,
          });

          if (response.data?.status === "ok") {
            window.clearTimeout(longWaitTimeout);
            setBackendReady(true);
            return;
          }
        } catch {
          if (controller.signal.aborted) {
            return;
          }
        }

        await new Promise((resolve) => {
          retryTimeout = window.setTimeout(resolve, 3000);
        });
      }
    };

    checkBackend();

    return () => {
      controller.abort();
      window.clearTimeout(retryTimeout);
      window.clearTimeout(longWaitTimeout);
    };
  }, []);

  if (!backendReady) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-linear-to-br from-neutral-bg-100 to-neutral-bg-300 px-6 dark:from-dark-bg-50 dark:to-dark-bg-100">
        <div className="fixed top-6 right-6">
          <ThemeToggleButton />
        </div>
        <section aria-live="polite" className="max-w-md text-center">
          <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-primary-100 dark:bg-dark-bg-200">
            <Logo className="w-16 translate-y-1 -translate-x-1.75" />
          </div>
          <h1 className="mb-3 text-2xl font-semibold text-text-primary dark:text-dark-text-primary">
            {takingLong ? "Still starting up..." : "Starting the backend..."}
          </h1>
          <p className="text-text-secondary dark:text-dark-text-secondary">
            {takingLong
              ? "The backend is taking longer than usual to wake up. We're checking again automatically."
              : "The backend may be asleep after a period of inactivity. This can take up to a minute; please keep this page open."}
          </p>
          <div
            role="status"
            aria-label="Checking backend status"
            className="mx-auto mt-6 h-6 w-6 animate-spin rounded-full border-2 border-primary-500 border-t-transparent"
          />
        </section>
      </main>
    );
  }

  return (
    <UserProvider>
      <RouterProvider router={router} />
    </UserProvider>
  );
}

export default App;
