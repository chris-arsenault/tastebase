import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { User } from "oidc-client-ts";
import { loadUser, onUserChanged, signIn, signOut } from "../auth";

export type AuthState = {
  status: "loading" | "signedOut" | "signedIn";
  token: string;
  username: string;
};

const signedOutAuth: AuthState = {
  status: "signedOut",
  token: "",
  username: "",
};

const getDisplayName = (user: User) => {
  const profile = user.profile as Record<string, unknown>;
  const name = [
    profile.name,
    profile.preferred_username,
    profile.email,
    profile["cognito:username"],
  ].find((value) => typeof value === "string" && value.length > 0);
  return typeof name === "string" ? name : "";
};

const authFor = (user: User | null): AuthState =>
  user?.id_token
    ? {
        status: "signedIn",
        token: user.id_token,
        username: getDisplayName(user),
      }
    : signedOutAuth;

type AuthSetter = Dispatch<SetStateAction<AuthState>>;
type MenuSetter = Dispatch<SetStateAction<boolean>>;

function useSession(setAuth: AuthSetter) {
  useEffect(() => {
    loadUser()
      .then((user) => setAuth(authFor(user)))
      .catch((error: unknown) => {
        console.error(error);
        setAuth(signedOutAuth);
      });
    return onUserChanged((user) => setAuth(authFor(user)));
  }, [setAuth]);
}

function useOutsideMenuClose(menuOpen: boolean, setMenuOpen: MenuSetter) {
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (menuOpen && !target.closest(".menu-container")) setMenuOpen(false);
    };
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [menuOpen, setMenuOpen]);
}

export function useAuth() {
  const [auth, setAuth] = useState<AuthState>({
    status: "loading",
    token: "",
    username: "",
  });
  const [menuOpen, setMenuOpen] = useState(false);
  useSession(setAuth);
  useOutsideMenuClose(menuOpen, setMenuOpen);

  const handleSignIn = (onError: (msg: string) => void) => {
    onError("");
    signIn().catch((error: unknown) => onError((error as Error).message));
  };
  const handleSignOut = () => {
    setAuth(signedOutAuth);
    setMenuOpen(false);
    signOut().catch((error: unknown) => console.error(error));
  };

  return {
    auth,
    menuOpen,
    setMenuOpen,
    authActions: { signIn: handleSignIn, signOut: handleSignOut },
  };
}
