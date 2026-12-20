# Módulos superiores de edifícios

Os três arquivos `building-upper-*.glb` são seções superiores recortadas de dois modelos Kenney fornecidos para esta atualização:

- `building-upper-hotel.glb`: seção superior do modelo **Skyscraper**, mantendo os pavimentos superiores, cobertura, esquadrias e antena; a parte térrea foi removida para encaixe sobre a loja do hotel.
- `building-upper-store-2f.glb`: seção superior de dois pavimentos do modelo **Large Building**, para as construções menores sobre as lojas da fileira comercial principal do outro lado da rua.
- `building-upper-store-3f.glb`: seção superior de três pavimentos do mesmo modelo, para variar a silhueta.

Os módulos são aplicados somente ao hotel e às lojas da fileira comercial principal oposta à pizzaria. As construções do bairro interno, as quadras de fundo e os edifícios distantes permanecem como estavam.

Os módulos são carregados uma vez por tipo e desenhados com `THREE.InstancedMesh`, compartilhando geometria e materiais entre as lojas. Não são carregados como cópias independentes.

As cores dos materiais originais são incorporadas como cores por vértice (`COLOR_0`), e as normais são exportadas explicitamente para manter a iluminação correta. Cada módulo é uma única primitiva GLB. Os modelos não incluem os pavimentos térreos removidos, pois encaixam sobre as lojas e fachadas comerciais existentes.


Os modelos-fonte Kenney foram fornecidos pelo usuário nesta conversa. As outras fachadas e lojas existentes não foram substituídas por estes módulos.