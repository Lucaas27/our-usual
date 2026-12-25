import { useRouter } from "expo-router";
import { ContactForm } from "../ui/contact-form";

export default function ContactScreen() {
  const router = useRouter();
  return (
    <ContactForm
      onClose={() => (router.canGoBack() ? router.back() : router.replace("/settings"))}
    />
  );
}
