import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { IoArrowBackOutline } from "react-icons/io5";

import api from "../api";
import { useUser } from "../context/userContext";
import ThemeToggleButton from "../components/buttons/ThemeToggleButton";
import FieldError from "../components/FieldError";
import logoWithName from "../assets/logowithname.png";

const fields = [
  { name: "username", label: "Username", autoComplete: "username" },
  { name: "first_name", label: "First name", autoComplete: "given-name" },
  { name: "last_name", label: "Last name", autoComplete: "family-name" },
  { name: "email", label: "Email", type: "email", autoComplete: "email" },
  {
    name: "phone_number",
    label: "Phone number",
    type: "tel",
    autoComplete: "tel",
  },
];

const Profile = () => {
  const { user, setUser } = useUser();
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm();

  useEffect(() => {
    if (user) {
      reset({
        username: user.username || "",
        first_name: user.first_name || "",
        last_name: user.last_name || "",
        email: user.email || "",
        phone_number: user.phone_number || "",
      });
    }
  }, [user, reset]);

  const onSubmit = async (profile) => {
    setSaveError("");
    setSaved(false);
    try {
      const response = await api.patch("/accounts/me/", profile);
      setUser(response.data);
      setSaved(true);
    } catch (error) {
      const responseErrors = error.response?.data;
      if (responseErrors && typeof responseErrors === "object") {
        Object.entries(responseErrors).forEach(([field, messages]) => {
          if (fields.some((item) => item.name === field)) {
            setError(field, {
              type: "server",
              message: Array.isArray(messages) ? messages[0] : messages,
            });
          }
        });
      }
      setSaveError(
        responseErrors?.detail ||
          "Unable to save your profile. Please try again.",
      );
    }
  };

  return (
    <div className="min-h-dvh bg-linear-to-br from-neutral-bg-100 to-neutral-bg-300 dark:from-dark-bg-50 dark:to-dark-bg-100">
      <header className="border-b border-neutral-bg-400 bg-neutral-bg-50 shadow-sm dark:border-dark-bg-300 dark:bg-dark-bg-100">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <Link to="/" aria-label="Back to chats">
            <img src={logoWithName} alt="WaveLine" className="w-32" />
          </Link>
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-text-primary hover:bg-neutral-bg-200 dark:text-dark-text-primary dark:hover:bg-dark-bg-200"
            >
              <IoArrowBackOutline className="h-5 w-5" />
              <span className="hidden sm:inline">Back to chats</span>
            </Link>
            <ThemeToggleButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-10">
        <section className="rounded-2xl border border-neutral-bg-300 bg-neutral-bg-50 p-6 shadow-lg dark:border-dark-bg-300 dark:bg-dark-bg-100 sm:p-8">
          <h1 className="text-2xl font-semibold text-text-primary dark:text-dark-text-primary">
            Profile
          </h1>
          <p className="mt-2 text-text-secondary dark:text-dark-text-secondary">
            Update the information associated with your account.
          </p>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-5">
            {fields.map(({ name, label, type = "text", autoComplete }) => (
              <div key={name} className="space-y-2">
                <label
                  htmlFor={name}
                  className="block text-sm font-medium text-text-primary dark:text-dark-text-primary"
                >
                  {label}
                </label>
                <input
                  id={name}
                  type={type}
                  autoComplete={autoComplete}
                  {...register(name, {
                    required:
                      name === "username" ? "Username is required" : false,
                  })}
                  className="block w-full rounded-xl border border-neutral-bg-300 bg-neutral-bg-100 px-4 py-3 text-text-primary focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200 dark:border-dark-bg-300 dark:bg-dark-bg-200 dark:text-dark-text-primary"
                />
                {errors[name] && <FieldError msg={errors[name].message} />}
              </div>
            ))}

            {saveError && <FieldError msg={saveError} />}
            {saved && (
              <p
                role="status"
                className="text-sm text-secondary-700 dark:text-secondary-400"
              >
                Profile updated.
              </p>
            )}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-xl bg-primary-600 px-4 py-3 font-medium text-white transition-colors hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? "Saving..." : "Save changes"}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
};

export default Profile;
