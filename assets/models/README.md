# Modelos 3D — Old Pizza’s

Os modelos abaixo são carregados localmente pelo módulo `js/city.js` usando `GLTFLoader`.

## Personagens

- `people/man-casual.glb`
- `people/man-long-sleeves.glb`
- `people/man-suit.glb`
- `people/man-variant.glb`
- `people/woman-casual.glb`
- `people/woman-formal.glb`
- `people/woman-adventurer.glb`

Os personagens são clonados com `SkeletonUtils` e usam os clips de caminhada incluídos nos GLBs (`Man_Walk`, `Walk` ou `Walking`). O código normaliza a altura, percorre as calçadas da rua frontal e atualiza cada `AnimationMixer` durante o jogo.

## Veículos

- `vehicles/sedan.glb`
- `vehicles/sedan-variant.glb`
- `vehicles/suv.glb`
- `vehicles/police.glb`
- `vehicles/taxi.glb`
- `vehicles/sports.glb`
- `vehicles/sports-variant.glb`
- `vehicles/hatchback.glb`
- `vehicles/stationwagon.glb`

Os veículos usam os nós independentes das rodas presentes nos modelos. `city.js` cria pivôs no centro geométrico de cada roda e aplica rotação proporcional à velocidade do carro.

## Créditos dos modelos

- Personagens e veículos Quaternius: arquivos enviados pelo usuário (`Animated Men Pack`, `Animated Woman by Quaternius` e `Cars Bundle`).
- Hatchback e Stationwagon: modelos de Kay Lousberg enviados pelo usuário.

Os arquivos foram incluídos no pacote para permitir execução local pelo Live Server, sem depender de URLs externas para os modelos.

## Árvores

- `trees/quaternius-trees.glb` — pacote com cinco árvores (NormalTree_1 a 5), de Quaternius.

As árvores das duas calçadas e as duas árvores de enquadramento do gramado são clonadas desses GLBs. Cada instância é ajustada pela altura, centralizada no solo e recebe colisão. As geometrias e os materiais originais são compartilhados entre as instâncias.

## Escritório (terminal administrativo)

- `office/desk.glb` — “Desk” por Quaternius.
- `office/computer.glb` — “Computer” por Poly by Google.

São carregados por `js/office.js`, normalizados por caixa envolvente. A tela do monitor é uma placa emissiva criada no código.
