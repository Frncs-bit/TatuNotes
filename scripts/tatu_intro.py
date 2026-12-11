"""Cena Manim Community opcional para renderizar a vinheta de abertura do TatuNotes em MP4/WebM.

Uso (requer `pip install manim` + FFmpeg):
    manim -qh scripts/tatu_intro.py TatuNotesIntro
"""
from pathlib import Path
import numpy as np
from manim import (
    Circle,
    Create,
    DashedVMobject,
    Dot,
    FadeIn,
    FadeOut,
    Group,
    ImageMobject,
    NumberPlane,
    ParametricFunction,
    Polygon,
    Scene,
    ShowPassingFlash,
    Text,
    VGroup,
    Write,
    DOWN,
    ORIGIN,
    PI,
    TAU,
    UP,
)

BG_COLOR = "#F5F0E6"
ACCENT_COLOR = "#54693E"
TERRACOTTA = "#C2703D"
INK_COLOR = "#332820"
MUTED_COLOR = "#8C7B6B"


class TatuNotesIntro(Scene):
    def construct(self) -> None:
        self.camera.background_color = BG_COLOR

        # 1. Plano cartesiano Manim
        plane = NumberPlane(
            x_range=[-8, 8, 1],
            y_range=[-5, 5, 1],
            background_line_style={"stroke_color": MUTED_COLOR, "stroke_opacity": 0.28, "stroke_width": 1},
            axis_config={"stroke_color": MUTED_COLOR, "stroke_opacity": 0.55},
        )
        self.play(Create(plane, run_time=0.6))

        # 2. Anéis geométricos + espiral áurea (casco do tatu) + hexágono do grafo
        outer_ring = Circle(radius=1.75, color=TERRACOTTA, stroke_width=3.2)
        inner_ring = DashedVMobject(Circle(radius=1.15, color=ACCENT_COLOR, stroke_width=2.2), num_dashes=28)

        spiral = ParametricFunction(
            lambda t: np.array([
                2.05 * (1 - 0.72 * t) * np.cos(t * 3.5 * PI - 0.75 * PI),
                2.05 * (1 - 0.72 * t) * np.sin(t * 3.5 * PI - 0.75 * PI),
                0.0,
            ]),
            t_range=[0, 1],
            color=ACCENT_COLOR,
            stroke_width=2.4,
        )

        hex_pts = [
            np.array([1.95 * np.cos(k * TAU / 6 - PI / 6), 1.95 * np.sin(k * TAU / 6 - PI / 6), 0.0])
            for k in range(6)
        ]
        hex_poly = Polygon(*hex_pts, color=TERRACOTTA, stroke_opacity=0.45, stroke_width=1.4)
        hex_dots = VGroup(*[Dot(p, radius=0.06, color=TERRACOTTA) for p in hex_pts])

        self.play(
            Create(outer_ring, run_time=0.65),
            Create(inner_ring, run_time=0.65),
            Create(spiral, run_time=0.7),
            Create(hex_poly, run_time=0.6),
            FadeIn(hex_dots, run_time=0.5),
        )

        # 3. Emblema oficial do tatu + título
        mark_path = Path(__file__).resolve().parent.parent / "public" / "tatu-mark.png"
        tatu_icon = ImageMobject(str(mark_path)).scale_to_fit_height(1.85).move_to(ORIGIN)
        title = Text("TatuNotes", font_size=48, color=INK_COLOR, weight="SEMIBOLD").next_to(tatu_icon, DOWN, buff=0.55)
        subtitle = Text("grafo · notas · local-first", font_size=18, color=MUTED_COLOR).next_to(title, DOWN, buff=0.18)

        flash_ring = Circle(radius=2.1, color=TERRACOTTA, stroke_width=3.5)
        self.play(
            FadeIn(tatu_icon, scale=0.78, run_time=0.45),
            ShowPassingFlash(flash_ring, time_width=0.45, run_time=0.55),
            Write(title, run_time=0.45),
            FadeIn(subtitle, shift=UP * 0.15, run_time=0.35),
        )
        self.wait(0.35)

        # 4. Encerramento suave
        self.play(
            FadeOut(Group(plane, outer_ring, inner_ring, spiral, hex_poly, hex_dots, tatu_icon, title, subtitle), run_time=0.45)
        )
