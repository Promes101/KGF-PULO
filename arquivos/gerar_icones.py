#!/usr/bin/env python3
"""Gera os icones do KGF-PULO: aviao de papel vermelho sobre preto."""

import random
from pathlib import Path

from PIL import Image, ImageDraw

PASTA = Path(__file__).resolve().parent

FUNDO = (5, 5, 6, 255)
VERMELHO = (255, 43, 43, 255)
VERMELHO_FRACO = (255, 43, 43, 55)


def desenhar(tamanho: int) -> Image.Image:
    escala = tamanho / 512
    imagem = Image.new("RGBA", (tamanho, tamanho), FUNDO)
    desenho = ImageDraw.Draw(imagem)

    # Chuva ao fundo
    random.seed(23)
    coluna_largura = max(6, int(22 * escala))
    for x in range(0, tamanho, coluna_largura):
        for _ in range(random.randint(3, 7)):
            y = random.randint(0, tamanho - coluna_largura)
            altura = random.randint(6, 26)
            largura_traco = max(2, coluna_largura - 7)
            desenho.rectangle(
                [x + 3, y, x + 3 + largura_traco, y + altura],
                fill=VERMELHO_FRACO,
            )

    # Moldura
    margem = int(18 * escala)
    desenho.rounded_rectangle(
        [margem, margem, tamanho - margem, tamanho - margem],
        radius=int(70 * escala),
        outline=VERMELHO,
        width=max(2, int(12 * escala)),
    )

    # Aviao de papel
    def p(x: float, y: float) -> tuple[int, int]:
        return (int(x * escala), int(y * escala))

    corpo = [p(70, 245), p(440, 105), p(232, 300)]
    asa = [p(232, 300), p(440, 105), p(258, 430)]
    cauda = [p(232, 300), p(70, 245), p(205, 335)]

    desenho.polygon(asa, fill=VERMELHO)
    desenho.polygon(cauda, fill=(200, 22, 22, 255))
    desenho.polygon(corpo, fill=(255, 70, 70, 255))

    # Linha do vinco
    desenho.line([p(258, 430), p(232, 300)], fill=(120, 10, 10, 255), width=max(1, int(5 * escala)))

    return imagem


if __name__ == "__main__":
    for tamanho in (192, 512):
        destino = PASTA / f"icon-{tamanho}.png"
        desenhar(tamanho).save(destino, "PNG")
        print(f"Criado {destino}")
