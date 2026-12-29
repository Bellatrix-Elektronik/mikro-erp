import { notFound } from "next/navigation";
import { getNotes } from "@/components/budget/data";
import { NotesList } from "@/components/budget/NotesList";
import { requireApprovedProfile } from "@/lib/auth";
import { canSeeBudget } from "@/lib/roles";

export default async function NotesPage() {
  const [profile, notes] = await Promise.all([requireApprovedProfile(), getNotes()]);
  if (!canSeeBudget(profile.role)) notFound();

  return <NotesList notes={notes} />;
}
