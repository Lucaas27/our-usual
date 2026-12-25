import { useLocalSearchParams, useRouter } from "expo-router";
import { forgetLastError, lastError } from "../last-error";
import { ContactForm } from "../ui/contact-form";

export default function ContactScreen() {
  const router = useRouter();
  /** Set for someone who said yes to sending what went wrong last time. */
  const { details } = useLocalSearchParams<{ details?: string }>();
  return (
    <ContactForm
      details={details ? lastError() : undefined}
      withDetails
      onSent={details ? forgetLastError : undefined}
      onClose={() => (router.canGoBack() ? router.back() : router.replace("/settings"))}
    />
  );
}
