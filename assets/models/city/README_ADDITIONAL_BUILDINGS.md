# Prédios adicionais

Esta atualização mantém intactas as construções superiores procedurais originais do hotel e de todas as lojas.

Foram acrescentados quatro prédios completos Kenney em quatro posições da terceira fileira de cenário:

- Duas instâncias de `building-large-kenney.glb`.
- Duas instâncias de `building-skyscraper-kenney.glb`.

Os modelos Big Building (Quaternius) e Building Red Corner (J-Toastie) enviados anteriormente já existiam na cidade original (`building-big.glb` e `building-corner.glb`) e continuam sendo usados nos mesmos pontos.

Os dois modelos novos são carregados uma vez por tipo e compartilhados via `THREE.InstancedMesh` por malha/material. Nos quatro pontos escolhidos, substituem somente volumes procedurais genéricos da fileira de fundo; não substituem lojas, hotel nem as construções superiores das fachadas comerciais.
