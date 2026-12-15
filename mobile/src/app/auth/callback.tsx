import { Redirect } from 'expo-router';

// Google sign-in normally returns through the auth session. This route handles an unexpected app reopen safely.
export default function AuthCallback() {
  return <Redirect href="/" />;
}
