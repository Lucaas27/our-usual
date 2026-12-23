import { useRouter } from "expo-router";
import { Credits } from "../ui/credits";

export default function CreditsScreen() {
  const router = useRouter();
  return <Credits onClose={() => (router.canGoBack() ? router.back() : router.replace("/"))} />;
}
