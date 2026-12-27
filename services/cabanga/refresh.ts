import { Cabanga as CabangaSession } from "cabangajs";

import { runAuthRefresh } from "@/services/auth/coordinator";
import { CredentialsMissingError } from "@/services/auth/errors";
import { useAccountStore } from "@/stores/account";
import { Auth } from "@/stores/account/types";

const persistRefreshToken = (accountId: string) => async ({ refreshToken }: { refreshToken: string }) => {
  const current =
    useAccountStore
      .getState()
      .accounts.flatMap(a => a.services)
      .find(s => s.id === accountId)?.auth ?? {};

  useAccountStore.getState().updateServiceAuthData(accountId, {
    ...current,
    refreshToken,
  });
};


export function refreshCabangaAccount(accountId: string, credentials: Auth) {
  return runAuthRefresh(accountId, credentials, { rotatesCredential: true }, async tracker => {
    const stored = tracker.readCredentials();
    if (!stored.refreshToken) {
      throw new CredentialsMissingError("Stored Cabanga refresh token is missing, relink the account.");
    }

    tracker.credentialSent(stored);
    tracker.awaitingNewCredential();

    const session = await CabangaSession.fromRefreshToken(stored.refreshToken, {
      onTokensRefreshed: persistRefreshToken(accountId),
    });

    const auth: Auth = {
      ...stored,
      refreshToken: session.refreshToken || stored.refreshToken,
      additionals: {
        ...stored.additionals,
        userId: session.userId,
        schoolId: session.schoolId,
      },
    };
    tracker.credentialReceived(auth);

    return { auth, session };
  });
}
