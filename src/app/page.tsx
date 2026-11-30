import { redirect } from "next/navigation";
import { HOME_PATH } from "@/lib/paths";

export default function HomePage() {
  redirect(HOME_PATH);
}
