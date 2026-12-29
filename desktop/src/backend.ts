/** The commands of the Rust side, see src-tauri/src/main.rs */
import { Channel, invoke } from "@tauri-apps/api/core";
import type { FromHelper, ToHelper } from "./protocol";

export type Folder = { path: string; name: string; isTrusted: boolean };

export type Setup = { folder: Folder | null; hasKey: boolean };

export const backend = {
  getSetup: () => invoke<Setup>("get_setup"),
  /** Opens the folder dialog. Nothing changes when the person cancels it */
  chooseFolder: () => invoke<Setup>("choose_folder"),
  trustFolder: () => invoke<Setup>("trust_folder"),
  saveKey: (key: string) => invoke<Setup>("save_key", { key }),
  removeKey: () => invoke<Setup>("remove_key"),
  startChat: (handleMessage: (message: FromHelper) => void) =>
    invoke<void>("start_chat", {
      onMessage: new Channel<FromHelper>(handleMessage),
    }),
  send: (message: ToHelper) => invoke<void>("send_to_helper", { message }),
  openBuilder: (url: string) => invoke<void>("open_builder", { url }),
};
