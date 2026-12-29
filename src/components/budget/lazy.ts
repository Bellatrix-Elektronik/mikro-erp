"use client";

import dynamic from "next/dynamic";

export const ConfirmDialog = dynamic(() => import("./dialogs").then((m) => m.ConfirmDialog));
export const SettingsDialog = dynamic(() => import("./dialogs").then((m) => m.SettingsDialog));
export const CashDialog = dynamic(() => import("./dialogs").then((m) => m.CashDialog));
export const NoteDialog = dynamic(() => import("./dialogs").then((m) => m.NoteDialog));
export const DebtDialog = dynamic(() => import("./dialogs").then((m) => m.DebtDialog));
export const PaymentDialog = dynamic(() => import("./dialogs").then((m) => m.PaymentDialog));
export const FoundationDialog = dynamic(() => import("./dialogs").then((m) => m.FoundationDialog));
export const OrderPickDialog = dynamic(() => import("./dialogs").then((m) => m.OrderPickDialog));
