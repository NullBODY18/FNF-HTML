import json
import re
import shutil
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox


def sanitize_folder_name(name: str) -> str:
    """Прибирає заборонені в назвах папок Windows символи та зайві пробіли."""
    cleaned = re.sub(r'[<>:"/\\|?*]', "", str(name)).strip()
    return cleaned.lower().replace(" ", "-") if cleaned else ""


def extract_song_name_from_json(json_folder: Path, fallback_name: str) -> str:
    """
    Пробує дістати назву пісні з metadata або chart JSON.
    Якщо не знаходить — повертає fallback_name.
    """
    if not json_folder.exists():
        return sanitize_folder_name(fallback_name)

    candidates = sorted(
        json_folder.rglob("*.json"),
        key=lambda p: (0 if "metadata" in p.name.lower() else 1, p.name),
    )

    possible_keys = ["songName", "song_name", "name", "title", "song"]

    for json_file in candidates:
        try:
            with json_file.open("r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            continue

        if not isinstance(data, dict):
            continue

        containers = [data]
        for v in data.values():
            if isinstance(v, dict):
                containers.append(v)

        for obj in containers:
            for key in possible_keys:
                val = obj.get(key)
                if isinstance(val, str) and val.strip():
                    return sanitize_folder_name(val)

    return sanitize_folder_name(fallback_name)


def copy_files_flat_or_tree(src_dir: Path, dst_dir: Path, extensions: set[str] | None = None) -> int:
    """Копіює файли з src_dir у dst_dir."""
    if not src_dir.exists():
        return 0

    count = 0
    for item in src_dir.rglob("*"):
        if not item.is_file():
            continue
        if extensions and item.suffix.lower() not in extensions:
            continue

        dst_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(item, dst_dir / item.name)
        count += 1
    return count


class SongImporterApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("Імпорт пісень (Songs Importer)")
        self.root.geometry("620x230")
        self.root.resizable(False, False)

        # Скрипт лежить у папці songs
        self.target_songs_dir = Path(__file__).resolve().parent

        self.music_var = tk.StringVar()
        self.json_var = tk.StringVar()
        self.status_var = tk.StringVar(value=f"Цільова папка: {self.target_songs_dir}")

        self._build_ui()

    def _build_ui(self):
        pad_x = 16
        pad_y = 10

        # Рядок 1: Папка пісень
        tk.Label(self.root, text="Папка пісень (музика):", font=("Segoe UI", 10)).grid(
            row=0, column=0, sticky="w", padx=pad_x, pady=(16, 4)
        )
        tk.Entry(self.root, textvariable=self.music_var, width=54, font=("Segoe UI", 9)).grid(
            row=1, column=0, sticky="we", padx=(pad_x, 8), pady=pad_y // 2
        )
        tk.Button(
            self.root, text="Огляд", width=10, font=("Segoe UI", 9), command=self.browse_music
        ).grid(row=1, column=1, padx=(0, pad_x), pady=pad_y // 2)

        # Рядок 2: Папка JSON
        tk.Label(self.root, text="Папка JSON (з оригінальної гри):", font=("Segoe UI", 10)).grid(
            row=2, column=0, sticky="w", padx=pad_x, pady=(8, 4)
        )
        tk.Entry(self.root, textvariable=self.json_var, width=54, font=("Segoe UI", 9)).grid(
            row=3, column=0, sticky="we", padx=(pad_x, 8), pady=pad_y // 2
        )
        tk.Button(
            self.root, text="Огляд", width=10, font=("Segoe UI", 9), command=self.browse_json
        ).grid(row=3, column=1, padx=(0, pad_x), pady=pad_y // 2)

        # Нижня панель: статус і кнопка Перенести
        tk.Label(
            self.root,
            textvariable=self.status_var,
            font=("Segoe UI", 8),
            fg="#666666",
            anchor="w",
        ).grid(row=4, column=0, sticky="w", padx=pad_x, pady=(14, 0))

        self.transfer_btn = tk.Button(
            self.root,
            text="Перенести",
            width=14,
            height=1,
            font=("Segoe UI", 10, "bold"),
            command=self.transfer_songs,
        )
        self.transfer_btn.grid(row=4, column=1, sticky="e", padx=(0, pad_x), pady=(12, 0))

    def browse_music(self):
        selected = filedialog.askdirectory(title="Обери папку пісень (музики)")
        if selected:
            self.music_var.set(selected)

    def browse_json(self):
        selected = filedialog.askdirectory(title="Обери папку JSON з оригінальної гри")
        if selected:
            self.json_var.set(selected)

    def transfer_songs(self):
        music_str = self.music_var.get().strip()
        json_str = self.json_var.get().strip()

        if not music_str and not json_str:
            messagebox.showwarning("Увага", "Обери хоча б одну папку: пісень або JSON.")
            return

        music_path = Path(music_str) if music_str else None
        json_path = Path(json_str) if json_str else None

        if music_path and not music_path.exists():
            messagebox.showerror("Помилка", f"Папку пісень не знайдено:\n{music_path}")
            return

        if json_path and not json_path.exists():
            messagebox.showerror("Помилка", f"Папку JSON не знайдено:\n{json_path}")
            return

        song_folders = set()
        if music_path:
            for p in music_path.iterdir():
                if p.is_dir():
                    song_folders.add(p.name)
        if json_path:
            for p in json_path.iterdir():
                if p.is_dir():
                    song_folders.add(p.name)

        if not song_folders:
            messagebox.showwarning("Увага", "У вибраних папках не знайдено підпапок з піснями.")
            return

        self.transfer_btn.config(state="disabled")
        self.root.update()

        try:
            imported_songs = 0
            total_jsons = 0
            total_music = 0

            for raw_folder_name in sorted(song_folders):
                src_music_song = (music_path / raw_folder_name) if music_path else Path()
                src_json_song = (json_path / raw_folder_name) if json_path else Path()

                final_song_name = extract_song_name_from_json(src_json_song, raw_folder_name)
                if not final_song_name:
                    final_song_name = raw_folder_name

                dest_song_dir = self.target_songs_dir / final_song_name
                dest_json_dir = dest_song_dir / "json"
                dest_music_dir = dest_song_dir / "music"

                j_count = copy_files_flat_or_tree(
                    src_json_song, dest_json_dir, extensions={".json"}
                )
                m_count = copy_files_flat_or_tree(
                    src_music_song,
                    dest_music_dir,
                    extensions={".ogg", ".mp3", ".wav", ".flac"},
                )

                if j_count > 0 or m_count > 0:
                    imported_songs += 1
                    total_jsons += j_count
                    total_music += m_count
                    print(f"[OK] {final_song_name}: json={j_count}, music={m_count}")

            summary = (
                f"Готово!\n"
                f"Оброблено пісень: {imported_songs}\n"
                f"Скопійовано JSON: {total_jsons}\n"
                f"Скопійовано аудіофайлів: {total_music}\n"
                f"Куди збережено: {self.target_songs_dir}"
            )
            self.status_var.set(f"Готово! Оброблено пісень: {imported_songs}")
            messagebox.showinfo("Перенесення завершено", summary)

        except Exception as e:
            messagebox.showerror("Помилка під час перенесення", str(e))
            self.status_var.set("Сталася помилка.")
        finally:
            self.transfer_btn.config(state="normal")


def main():
    root = tk.Tk()
    SongImporterApp(root)
    root.mainloop()


if __name__ == "__main__":
    main()