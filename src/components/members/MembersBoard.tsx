"use client";

import { useState, useTransition, type ReactNode } from "react";
import { approveMembers, assignMember, deactivateMember } from "@/app/actions/memberActions";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/Modal";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { EmptyState, Notice, PageHeader, Panel, ToneBadge } from "@/components/ui/page";
import { formatDate } from "@/lib/money";
import { ROLE_LABELS, TEAMS, TEAM_LABELS, roleNeedsTeam, roleTitle } from "@/lib/roles";
import type { TeamType, UserProfile, UserRole } from "@/lib/supabase/database.types";

const ROLE_ORDER: UserRole[] = ["engineer", "executive", "finance", "finance_captain"];
/** Toplu onaya açık roller; diğerleri tek tek onaylanır (sunucu da denetler). */
const canBulk = (role: UserRole) => role === "engineer" || role === "finance";

interface Choice {
  role: UserRole;
  team: TeamType | "";
}

const isPending = (u: UserProfile) => !u.is_approved && !u.deactivated_at;
const savedChoice = (u: UserProfile): Choice =>
  isPending(u) ? { role: u.requested_role, team: u.requested_team ?? "" } : { role: u.role, team: u.team ?? "" };
const fold = (value: string) => value.toLocaleLowerCase("tr").replace(/ı/g, "i");

function appliedFor(u: UserProfile): string {
  return u.requested_team ? `${TEAM_LABELS[u.requested_team]} ekibi` : ROLE_LABELS[u.requested_role];
}

export function MembersBoard({ users, currentUserId }: { users: UserProfile[]; currentUserId: string }) {
  const [query, setQuery] = useState("");
  const [teamFilter, setTeamFilter] = useState<TeamType | "">("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "">("");
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [closing, setClosing] = useState<UserProfile | null>(null);
  const [closeError, setCloseError] = useState<string>();
  const [busy, startTransition] = useTransition();

  const choiceOf = (u: UserProfile) => choices[u.id] ?? savedChoice(u);
  const matches = (u: UserProfile) => fold(`${u.full_name} ${u.email}`).includes(fold(query.trim()));

  const allApproved = users.filter((u) => u.is_approved);
  const pending = users.filter((u) => isPending(u) && matches(u));
  const approved = allApproved.filter(
    (u) => matches(u) && (!teamFilter || u.team === teamFilter) && (!roleFilter || u.role === roleFilter),
  );
  const closed = users.filter((u) => !u.is_approved && u.deactivated_at && matches(u));

  const bulkReady = (u: UserProfile) => {
    const c = choiceOf(u);
    return canBulk(c.role) && (!roleNeedsTeam(c.role) || c.team !== "");
  };
  // Aramayla gizlenen veya artık uygun olmayan seçimler onaylanmaz.
  const chosen = pending.filter((u) => selected.has(u.id) && bulkReady(u));

  const setError = (id: string, message?: string) =>
    setErrors(({ [id]: _old, ...rest }) => (message ? { ...rest, [id]: message } : rest));

  const save = (u: UserProfile) => {
    const { role, team } = choiceOf(u);
    setError(u.id);
    startTransition(async () => {
      const result = await assignMember(u.id, role, team);
      if (!result.ok) setError(u.id, result.error ?? "Kaydedilemedi.");
      else setChoices(({ [u.id]: _saved, ...rest }) => rest);
    });
  };

  const approveSelected = () => {
    setErrors({});
    startTransition(async () => {
      const failed = await approveMembers(chosen.map((u) => ({ userId: u.id, ...choiceOf(u) })));
      setErrors(failed);
      setSelected(new Set(Object.keys(failed)));
    });
  };

  const rowProps = (u: UserProfile) => ({
    user: u,
    choice: choiceOf(u),
    isSelf: u.id === currentUserId,
    busy,
    error: errors[u.id],
    onChoice: (c: Choice) => setChoices((all) => ({ ...all, [u.id]: c })),
    onSave: () => save(u),
  });

  const me = allApproved.find((u) => u.id === currentUserId);
  const missing = [
    ...TEAMS.filter((t) => !allApproved.some((u) => u.role === "executive" && u.team === t)).map((t) => roleTitle("executive", t)),
    ...(allApproved.some((u) => u.role === "finance_captain") ? [] : ["finans kaptanı"]),
  ];

  return (
    <>
      <PageHeader title="Üyeler" description="Başvuruları onaylayın, rol ve ekip atayın." />
      <div className="space-y-5">
        {me && !me.team && (
          <Notice tone="warn">Kendi ekibiniz henüz seçilmemiş. Aşağıdaki satırınızdan ekibinizi seçin; bu seçimi sonradan siz değiştiremezsiniz.</Notice>
        )}
        {missing.length > 0 && <Notice tone="warn">Atanmamış görev: {missing.join(", ")}. Sipariş akışı bu kişiler olmadan ilerlemez.</Notice>}

        <Input type="search" aria-label="Ad veya e-posta ara" placeholder="Ad veya e-posta ara" value={query} onChange={(e) => setQuery(e.target.value)} className="max-w-sm" />

        {pending.length > 0 && (
          <Panel
            title={`Bekleyen başvurular (${pending.length})`}
            description="Toplu onay üye ve finans rolü içindir; kaptan ve finans kaptanı tek tek onaylanır."
            actions={
              <Button size="sm" disabled={busy || chosen.length === 0} onClick={approveSelected}>
                Seçilenleri onayla ({chosen.length})
              </Button>
            }
            flush
          >
            <ul className="divide-y">
              {pending.map((u) => (
                <MemberRow
                  key={u.id}
                  {...rowProps(u)}
                  checkbox={
                    <input
                      type="checkbox"
                      aria-label={`${u.full_name || u.email}: toplu onaya seç`}
                      className="mt-1 size-4 shrink-0 accent-primary"
                      checked={selected.has(u.id) && bulkReady(u)}
                      disabled={busy || !bulkReady(u)}
                      onChange={(e) => {
                        const next = new Set(selected);
                        if (e.target.checked) next.add(u.id);
                        else next.delete(u.id);
                        setSelected(next);
                      }}
                    />
                  }
                />
              ))}
            </ul>
          </Panel>
        )}

        <Panel
          title={`Onaylı üyeler (${approved.length})`}
          actions={
            <>
              <NativeSelect size="sm" aria-label="Ekibe göre süz" value={teamFilter} onChange={(e) => setTeamFilter(e.target.value as TeamType | "")}>
                <NativeSelectOption value="">Tüm ekipler</NativeSelectOption>
                {TEAMS.map((t) => (
                  <NativeSelectOption key={t} value={t}>
                    {TEAM_LABELS[t]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <NativeSelect size="sm" aria-label="Role göre süz" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as UserRole | "")}>
                <NativeSelectOption value="">Tüm roller</NativeSelectOption>
                {ROLE_ORDER.map((r) => (
                  <NativeSelectOption key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </>
          }
          flush
        >
          {approved.length === 0 ? (
            <EmptyState title={allApproved.length === 0 ? "Onaylı üye yok" : "Eşleşen üye yok"} />
          ) : (
            <ul className="divide-y">
              {approved.map((u) => (
                <MemberRow
                  key={u.id}
                  {...rowProps(u)}
                  onClose={() => {
                    setCloseError(undefined);
                    setClosing(u);
                  }}
                />
              ))}
            </ul>
          )}
        </Panel>

        {closed.length > 0 && (
          <Panel title={`Kapatılmış üyelikler (${closed.length})`} flush>
            <ul className="divide-y">
              {closed.map((u) => (
                <MemberRow key={u.id} {...rowProps(u)} />
              ))}
            </ul>
          </Panel>
        )}
      </div>

      {closing && (
        <Modal title="Üyeliği kapat" onClose={() => setClosing(null)}>
          <p className="font-medium">{closing.full_name || closing.email}</p>
          <p>Panele giremez, siparişleri ve geçmişi kalır.</p>
          <FormError message={closeError} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setClosing(null)}>
              Vazgeç
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() =>
                startTransition(async () => {
                  const result = await deactivateMember(closing.id);
                  if (!result.ok) setCloseError(result.error ?? "Kapatılamadı.");
                  else setClosing(null);
                })
              }
            >
              {busy ? "Kapatılıyor…" : "Üyeliği kapat"}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

function MemberRow({
  user,
  choice: { role, team },
  isSelf,
  busy,
  error,
  checkbox,
  onChoice,
  onSave,
  onClose,
}: {
  user: UserProfile;
  choice: Choice;
  isSelf: boolean;
  busy: boolean;
  error?: string;
  checkbox?: ReactNode;
  onChoice: (choice: Choice) => void;
  onSave: () => void;
  onClose?: () => void;
}) {
  const saved = savedChoice(user);
  const waiting = isPending(user);
  const needsTeam = roleNeedsTeam(role);
  const locked = isSelf && user.team !== null;
  const changed = !user.is_approved || role !== saved.role || (needsTeam && team !== saved.team);

  return (
    <li className="grid items-center gap-x-6 gap-y-2 px-4 py-2.5 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex min-w-0 items-start gap-3">
        {checkbox}
        <div className="min-w-0">
          <div className="font-medium">
            {user.full_name || "Ad girilmemiş"}
            {isSelf && <span className="font-normal text-muted-foreground"> (siz)</span>}
            {user.is_admin && (
              <ToneBadge tone="info" className="ml-2">
                Panel yöneticisi
              </ToneBadge>
            )}
          </div>
          <div className="truncate text-xs text-muted-foreground">
            {user.email}
            {waiting && `, ${appliedFor(user)} için ${formatDate(user.created_at)} tarihinde başvurdu`}
            {user.deactivated_at && `, ${formatDate(user.deactivated_at)} tarihinde kapatıldı`}
          </div>
          {waiting && user.application_note && <p className="mt-1 max-w-2xl whitespace-pre-line">{user.application_note}</p>}
        </div>
      </div>

      {locked ? (
        <div className="text-muted-foreground">
          {roleTitle(user.role, user.team)}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect
            size="sm"
            aria-label={`${user.full_name}: rol`}
            value={role}
            disabled={isSelf || busy}
            onChange={(e) => onChoice({ role: e.target.value as UserRole, team })}
          >
            {ROLE_ORDER.map((r) => (
              <NativeSelectOption key={r} value={r}>
                {ROLE_LABELS[r]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {needsTeam && (
            <NativeSelect size="sm" aria-label={`${user.full_name}: ekip`} value={team} disabled={busy} onChange={(e) => onChoice({ role, team: e.target.value as TeamType })}>
              <NativeSelectOption value="" disabled>
                Ekip seçin
              </NativeSelectOption>
              {TEAMS.map((t) => (
                <NativeSelectOption key={t} value={t}>
                  {TEAM_LABELS[t]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          <Button size="sm" variant="outline" disabled={busy || !changed || (needsTeam && !team)} onClick={onSave}>
            {user.is_approved ? "Kaydet" : user.deactivated_at ? "Yeniden aç" : "Onayla"}
          </Button>
          {onClose && !isSelf && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={onClose}>
              Üyeliği kapat
            </Button>
          )}
        </div>
      )}
      {role === "finance_captain" && !(user.is_approved && saved.role === "finance_captain") && (
        <p className="text-xs text-muted-foreground md:col-span-2">Kaydederseniz bütçe modülü bu kişiye açılır, önceki finans kaptanı finans üyesine döner.</p>
      )}
      {waiting && !canBulk(role) && (
        <p className="text-xs text-warn md:col-span-2">{ROLE_LABELS[role]} yetkisi geniştir; bu başvuruyu kontrol edip tek başına onaylayın.</p>
      )}
      {error && (
        <div className="md:col-span-2">
          <FormError message={error} />
        </div>
      )}
    </li>
  );
}
