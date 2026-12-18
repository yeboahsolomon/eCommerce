"use client";

import { GoogleLogin, GoogleOAuthProvider, type GoogleLoginProps } from "@react-oauth/google";

const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

/**
 * Google's sign-in button, with its own provider: Google's script (about 90 KB) then
 * loads only on the few pages that show the button, not on every page of the shop.
 */
export default function GoogleButton(props: GoogleLoginProps) {
  if (!clientId) return null;
  return (
    <GoogleOAuthProvider clientId={clientId}>
      <GoogleLogin {...props} />
    </GoogleOAuthProvider>
  );
}
