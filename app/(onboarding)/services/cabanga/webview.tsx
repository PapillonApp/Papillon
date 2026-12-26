import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import * as Crypto from "expo-crypto";
import { useTranslation } from "react-i18next";
import { Cabanga } from "cabangajs";

import { useAccountStore } from "@/stores/account";
import { Services } from "@/stores/account/types";
import uuid from "@/utils/uuid/uuid";
import OnboardingWebView from "../../components/OnboardingWebView";

const AUTH_URL = "https://login.scolares.be/auth/realms/horizon/protocol/openid-connect/auth";
const TOKEN_URL = "https://login.scolares.be/auth/realms/horizon/protocol/openid-connect/token";
const CLIENT_ID = "cabanga-frontend";
const REDIRECT_URI = "https://app.cabanga.be/";

export default function CabangaWebView() {
  const { t } = useTranslation();
  const [loginURL, setLoginURL] = useState<string>();
  const flowRef = useRef<{ verifier: string; state: string } | null>(null);
  const consumedRef = useRef<string | null>(null);
  const isProcessingRef = useRef(false);

  useEffect(() => {
    (async () => {
      const verifier = Crypto.randomUUID().replace(/-/g, "") + Crypto.randomUUID().replace(/-/g, "");
      const state = Crypto.randomUUID();
      const nonce = Crypto.randomUUID();

      const digest = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        verifier,
        { encoding: Crypto.CryptoEncoding.BASE64 }
      );
      const challenge = digest.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

      flowRef.current = { verifier, state };

      const auth = new URL(AUTH_URL);
      auth.searchParams.set("client_id", CLIENT_ID);
      auth.searchParams.set("redirect_uri", REDIRECT_URI);
      auth.searchParams.set("state", state);
      auth.searchParams.set("response_mode", "fragment");
      auth.searchParams.set("response_type", "code");
      auth.searchParams.set("scope", "openid");
      auth.searchParams.set("nonce", nonce);
      auth.searchParams.set("code_challenge", challenge);
      auth.searchParams.set("code_challenge_method", "S256");
      setLoginURL(auth.toString());
    })();
  }, []);

  const handleRedirect = async (url: string) => {
    const flow = flowRef.current;
    if (!flow || isProcessingRef.current) return;

    const parsed = new URL(url);
    // code is in the fragment: https://app.cabanga.be/#code=...&state=...
    const params = new URLSearchParams(parsed.hash.replace(/^#/, "") || parsed.search.replace(/^\?/, ""));
    const code = params.get("code");
    const returnedState = params.get("state");
    const oauthError = params.get("error");

    if (oauthError) {
      Alert.alert(t("Alert_Auth_Error"), params.get("error_description") ?? oauthError);
      return;
    }
    if (!code || returnedState !== flow.state || consumedRef.current === code) return;

    consumedRef.current = code;
    isProcessingRef.current = true;

    try {
      const response = await fetch(TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: CLIENT_ID,
          code,
          redirect_uri: REDIRECT_URI,
          code_verifier: flow.verifier,
        }).toString(),
      });
      if (!response.ok) {
        throw new Error(`Token exchange failed: ${response.status} ${await response.text()}`);
      }
      const tokens = await response.json();

      const session = await Cabanga.fromRefreshToken(tokens.refresh_token);
      const [profile] = await session.getUsers();

      const store = useAccountStore.getState();
      const id = uuid();
      store.addAccount({
        id,
        firstName: profile?.firstName ?? "",
        lastName: profile?.lastName ?? "",
        schoolName: profile?.schoolName ?? "",
        services: [{
          id: uuid(),
          serviceId: Services.CABANGA,
          auth: {
            refreshToken: session.refreshToken,
            additionals: { userId: session.userId, schoolId: session.schoolId },
          },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      store.setLastUsedAccount(id);
      router.dismissTo("/");
    } catch (e) {
      consumedRef.current = null;
      isProcessingRef.current = false;
      Alert.alert(t("Alert_Auth_Error"), t("ONBOARDING_ALERT_LOGIN_ABORTED"));
    }
  };

  return (
    <OnboardingWebView
      source={loginURL ? { uri: loginURL } : { html: `<h1>${t("ONBOARDING_LOADING")}</h1>` }}
      onShouldStartLoadWithRequest={(request) => {
        if (request.url.startsWith(REDIRECT_URI)) {
          void handleRedirect(request.url); // async work in background
          return false;                     // never actually load app.cabanga.be
        }
        return true;
      }}
    />
  );
}
