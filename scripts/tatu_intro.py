"""Cena Manim Community minimalista para renderizar a vinheta de abertura do TatuNotes em MP4/WebM.

Uso (requer `pip install manim` + FFmpeg):
    manim -qh scripts/tatu_intro.py TatuNotesIntro
"""
from pathlib import Path
from manim import (
    Circle,
    Create,
    FadeIn,
    FadeOut,
    Group,
    ImageMobject,
    Line,
    RoundedRectangle,
    Scene,
    ShowPassingFlash,
    Text,
    VGroup,
    Write,
    DOWN,
    LEFT,
    ORIGIN,
    RIGHT,
    UP,
)

BG_COLOR = "#F5F0E6"
MOSS_COLOR = "#54693E"
TERRACOTTA = "#C2703D"
INK_COLOR = "#332820"
MUTED_COLOR = "#8C7B6B"


class TatuNotesIntro(Scene):
    def construct(self) -> None:
        self.camera.background_color = BG_COLOR

        # 1. Dois eixos minimalistas sutis cruzando a origem
        axes = VGroup(
            Line(LEFT * 3.2, RIGHT * 3.2, stroke_color=MUTED_COLOR, stroke_opacity=0.25, stroke_width=1.4),
            Line(DOWN * 2.4, UP * 2.4, stroke_color=MUTED_COLOR, stroke_opacity=0.25, stroke_width=1.4),
        )
        self.play(Create(axes, run_time=0.4))

        # 2. Único anel circular limpo + emblema oficial do tatu centralizado
        ring = Circle(radius=1.35, color=TERRACOTTA, stroke_width=2.6)
        badge = RoundedRectangle(
            corner_radius=0.38,
            width=1.8,
            height=1.8,
            fill_color=MOSS_COLOR,
            fill_opacity=1.0,
            stroke_width=0,
        ).move_to(ORIGIN)

        mark_path = Path(__file__).resolve().parent.parent / "public" / "tatu-mark.png"
        tatu_icon = ImageMobject(str(mark_path)).scale_to_fit_height(1.32).move_to(ORIGIN)
        title = Text("TatuNotes", font_size=44, color=INK_COLOR, weight="SEMIBOLD").next_to(ring, DOWN, buff=0.45)

        pulse = Circle(radius=1.6, color=TERRACOTTA, stroke_width=2.2)
        self.play(
            Create(ring, run_time=0.55),
            FadeIn(Group(badge, tatu_icon), scale=0.84, run_time=0.42),
            ShowPassingFlash(pulse, time_width=0.45, run_time=0.5),
            Write(title, run_time=0.4),
        )
        self.wait(0.25)

        # 3. Encerramento suave
        self.play(FadeOut(Group(axes, ring, badge, tatu_icon, title), run_time=0.38))
