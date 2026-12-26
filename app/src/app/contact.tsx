import { useLocalSearchParams, useRouter } from "expo-router";
import { askToLookAgain } from "../account";
import { forgetLastError, lastError } from "../last-error";
import { ContactForm } from "../ui/contact-form";

export default function ContactScreen() {
  const router = useRouter();
  /** Set for someone who said yes to sending what went wrong last time. */
  const { details, photo } = useLocalSearchParams<{
    details?: string;
    /** The ID of a photo of theirs that a computer hid. */
    photo?: string;
  }>();
  return (
    <ContactForm
      details={details ? lastError() : undefined}
      withDetails
      about={photo ? `Please look at my photo again.\n\nPhoto: ${photo}` : undefined}
      onSent={photo ? () => void askToLookAgain(photo) : details ? forgetLastError : undefined}
      onClose={() => (router.canGoBack() ? router.back() : router.replace("/settings"))}
    />
  );
}
