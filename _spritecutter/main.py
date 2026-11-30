import os
import re
import tkinter as tk
from tkinter import filedialog, messagebox
import xml.etree.ElementTree as ET
from PIL import Image


def sanitize_filename(name: str) -> str:
    """Прибирає небезпечні символи для назв файлів/папок."""
    cleaned = re.sub(r'[\\/:*?"<>|]+', "_", name).strip()
    return cleaned or "sprite"


def _escape_attr_brackets(match: re.Match) -> str:
    """Екранує '<' і '>' усередині значень атрибутів XML."""
    prefix = match.group(1)
    value = match.group(2)
    quote = match.group(3)
    value = value.replace("<", "&lt;").replace(">", "&gt;")
    return f"{prefix}{value}{quote}"


def parse_xml_safe(xml_path: str) -> ET.Element:
    """Читає XML і за потреби екранує некоректні '&', '<' та '>'."""
    with open(xml_path, "r", encoding="utf-8") as f:
        xml_text = f.read()

    try:
        return ET.fromstring(xml_text)
    except ET.ParseError:
        # 1. Екрануємо невалідні '&'
        fixed = re.sub(
            r"&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)",
            "&amp;",
            xml_text,
        )
        # 2. Екрануємо '<' і '>' усередині значень атрибутів (наприклад, name="<0000")
        fixed = re.sub(
            r'(\s+[A-Za-z_:][\w:.-]*\s*=\s*")([^"]*)(")',
            _escape_attr_brackets,
            fixed,
        )
        fixed = re.sub(
            r"(\s+[A-Za-z_:][\w:.-]*\s*=\s*')([^']*)(')",
            _escape_attr_brackets,
            fixed,
        )
        return ET.fromstring(fixed)


def detect_fps_from_xml(root: ET.Element, default_fps: float = 24.0) -> float:
    """Намагається автоматично визначити FPS із XML."""
    fps_keys = ("fps", "FPS", "frameRate", "framerate", "FrameRate")
    for elem in [root] + list(root.iter()):
        for key in fps_keys:
            val = elem.attrib.get(key)
            if val is not None:
                match = re.search(r"\d+(?:[.,]\d+)?", str(val))
                if match:
                    fps = float(match.group(0).replace(",", "."))
                    if fps > 0:
                        return fps

    duration_keys = ("frameDuration", "frameduration", "duration")
    for elem in [root] + list(root.iter()):
        for key in duration_keys:
            val = elem.attrib.get(key)
            if val is not None:
                match = re.search(r"\d+(?:[.,]\d+)?", str(val))
                if match:
                    dur = float(match.group(0).replace(",", "."))
                    if dur > 0:
                        if dur > 1:
                            return round(1000.0 / dur, 2)
                        return round(1.0 / dur, 2)

    return default_fps


def format_fps(fps: float) -> str:
    """Форматує FPS красиво (24 замість 24.0, якщо ціле)."""
    if fps.is_integer():
        return str(int(fps))
    return f"{fps:g}"


def cut_sprites(png_path: str, xml_path: str, base_dir: str) -> tuple[str, str]:
    projects_root = os.path.join(base_dir, "projects")
    os.makedirs(projects_root, exist_ok=True)

    png_base_name = os.path.splitext(os.path.basename(png_path))[0]
    project_dir = os.path.join(projects_root, sanitize_filename(png_base_name))
    os.makedirs(project_dir, exist_ok=True)

    root = parse_xml_safe(xml_path)

    detected_fps = detect_fps_from_xml(root, default_fps=24.0)
    fps_str = format_fps(detected_fps)

    fps_file_path = os.path.join(project_dir, "fps.txt")
    with open(fps_file_path, "w", encoding="utf-8") as f:
        f.write(f"{fps_str}\n")

    subtextures = root.findall(".//SubTexture")
    if not subtextures:
        raise ValueError("У XML не знайдено тегів <SubTexture>.")

    saved_count = 0
    with Image.open(png_path) as sheet:
        sheet = sheet.convert("RGBA")
        sheet_w, sheet_h = sheet.size

        for idx, elem in enumerate(subtextures, start=1):
            attrs = elem.attrib
            raw_name = attrs.get("name") or f"sprite_{idx:04d}"

            try:
                x = int(float(attrs["x"]))
                y = int(float(attrs["y"]))
                w = int(float(attrs["width"]))
                h = int(float(attrs["height"]))
            except (KeyError, ValueError) as exc:
                raise ValueError(f"Некоректні координати у спрайта #{idx} ({raw_name})") from exc

            if w <= 0 or h <= 0:
                continue

            left = max(0, x)
            top = max(0, y)
            right = min(sheet_w, x + w)
            bottom = min(sheet_h, y + h)

            if right <= left or bottom <= top:
                continue

            cropped = sheet.crop((left, top, right, bottom))

            if all(k in attrs for k in ("frameWidth", "frameHeight")):
                try:
                    fw = int(float(attrs["frameWidth"]))
                    fh = int(float(attrs["frameHeight"]))
                    fx = int(float(attrs.get("frameX", 0)))
                    fy = int(float(attrs.get("frameY", 0)))
                    if fw > 0 and fh > 0:
                        canvas = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
                        canvas.paste(cropped, (-fx, -fy))
                        cropped = canvas
                except ValueError:
                    pass

            safe_sprite_name = sanitize_filename(raw_name)
            if not safe_sprite_name.lower().endswith(".png"):
                safe_sprite_name += ".png"

            out_path = os.path.join(project_dir, safe_sprite_name)
            if os.path.exists(out_path):
                base_s, ext_s = os.path.splitext(safe_sprite_name)
                out_path = os.path.join(project_dir, f"{base_s}_{idx}{ext_s}")

            cropped.save(out_path, format="PNG")
            saved_count += 1

    if saved_count == 0:
        raise ValueError("Не вдалося зберегти жодного спрайту.")

    return project_dir, fps_str


class SpriteCutterApp:
    def __init__(self, root: tk.Tk, base_dir: str):
        self.root = root
        self.base_dir = base_dir
        self.root.title("Різалка спрайтів (PNG + XML)")
        self.root.geometry("520x210")
        self.root.resizable(False, False)

        self.png_var = tk.StringVar()
        self.xml_var = tk.StringVar()

        self._build_ui()

    def _build_ui(self):
        pad = {"padx": 12, "pady": 8}

        tk.Label(self.root, text="PNG файл:").grid(row=0, column=0, sticky="w", **pad)
        tk.Entry(self.root, textvariable=self.png_var, width=42).grid(row=0, column=1, **pad)
        tk.Button(self.root, text="Вибрати", command=self.pick_png).grid(row=0, column=2, **pad)

        tk.Label(self.root, text="XML файл:").grid(row=1, column=0, sticky="w", **pad)
        tk.Entry(self.root, textvariable=self.xml_var, width=42).grid(row=1, column=1, **pad)
        tk.Button(self.root, text="Вибрати", command=self.pick_xml).grid(row=1, column=2, **pad)

        tk.Button(
            self.root,
            text="Різати",
            command=self.on_cut,
            bg="#2e7d32",
            fg="white",
            font=("Arial", 11, "bold"),
            width=18,
            height=2,
        ).grid(row=2, column=0, columnspan=3, pady=16)

    def pick_png(self):
        path = filedialog.askopenfilename(
            title="Виберіть PNG файл",
            filetypes=[("PNG зображення", "*.png"), ("Усі файли", "*.*")],
        )
        if path:
            self.png_var.set(path)

    def pick_xml(self):
        path = filedialog.askopenfilename(
            title="Виберіть XML файл",
            filetypes=[("XML файли", "*.xml"), ("Усі файли", "*.*")],
        )
        if path:
            self.xml_var.set(path)

    def on_cut(self):
        png_path = self.png_var.get().strip()
        xml_path = self.xml_var.get().strip()

        if not png_path or not os.path.isfile(png_path):
            messagebox.showerror("Помилка", "Виберіть коректний PNG файл.")
            return

        if not xml_path or not os.path.isfile(xml_path):
            messagebox.showerror("Помилка", "Виберіть коректний XML файл.")
            return

        try:
            out_dir, fps_str = cut_sprites(png_path, xml_path, self.base_dir)
        except Exception as exc:
            messagebox.showerror("Помилка під час різання", str(exc))
            return

        messagebox.showinfo(
            "Готово",
            f"Спрайти нарізано! FPS: {fps_str}\nПапка:\n{out_dir}",
        )


if __name__ == "__main__":
    script_dir = os.path.dirname(os.path.abspath(__file__))
    os.makedirs(os.path.join(script_dir, "projects"), exist_ok=True)

    app_root = tk.Tk()
    SpriteCutterApp(app_root, script_dir)
    app_root.mainloop()