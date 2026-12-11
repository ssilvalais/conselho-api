const bcrypt = require('bcryptjs');
const pool = require('../config/db');

// POST /api/alunos/pre-cadastro  (só coordenador)
// O coordenador cria o registro do aluno ANTES dele existir no app.
// O aluno ainda não tem senha — ele define isso na "ativação".
async function preCadastrar(req, res) {
  const { matricula, nomeCompleto, dataNascimento, turmaId, telefone, endereco, nomeResponsavel } = req.body;

  if (!matricula || !nomeCompleto || !dataNascimento || !turmaId) {
    return res.status(400).json({ erro: 'Matrícula, nome completo, data de nascimento e turma são obrigatórios.' });
  }

  try {
    const [existentes] = await pool.query('SELECT id FROM alunos WHERE matricula = ?', [matricula]);
    if (existentes.length > 0) {
      return res.status(409).json({ erro: 'Já existe um aluno com essa matrícula.' });
    }

    const nomeEmMaiuscula = nomeCompleto.toUpperCase();

    const [resultado] = await pool.query(
      `INSERT INTO alunos
        (matricula, nome_completo, data_nascimento, turma_id, telefone, endereco, nome_responsavel, cadastrado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        matricula,
        nomeEmMaiuscula,
        dataNascimento, // formato esperado: "AAAA-MM-DD"
        turmaId,
        telefone || null,
        endereco || null,
        nomeResponsavel || null,
        req.usuario.id, // vem do token do coordenador
      ]
    );

    return res.status(201).json({
      mensagem: 'Aluno pré-cadastrado com sucesso. Ele já pode ativar o acesso dele no app.',
      id: resultado.insertId,
    });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: 'Erro interno ao pré-cadastrar aluno.' });
  }
}

// POST /api/alunos/ativar
// O ALUNO usa essa rota (sem precisar estar logado ainda).
// Ele confirma matrícula + data de nascimento e define a própria senha.
async function ativar(req, res) {
  const { matricula, dataNascimento, senha } = req.body;

  if (!matricula || !dataNascimento || !senha) {
    return res.status(400).json({ erro: 'Preencha todos os campos.' });
  }

  if (senha.length < 6) {
    return res.status(400).json({ erro: 'A senha deve ter pelo menos 6 caracteres.' });
  }

  try {
    const [linhas] = await pool.query('SELECT * FROM alunos WHERE matricula = ?', [matricula]);
    const aluno = linhas[0];

    if (!aluno) {
      return res.status(404).json({ erro: 'Matrícula não encontrada. Fale com a coordenação.' });
    }

    if (aluno.ativado) {
      return res.status(409).json({ erro: 'Este cadastro já foi ativado. Faça login normalmente.' });
    }

    const dataBanco = new Date(aluno.data_nascimento).toISOString().slice(0, 10);
    if (dataBanco !== dataNascimento) {
      return res.status(401).json({ erro: 'Data de nascimento não confere com o cadastro.' });
    }

    const senhaHash = await bcrypt.hash(senha, 10);

    await pool.query(
      'UPDATE alunos SET senha_hash = ?, ativado = 1 WHERE id = ?',
      [senhaHash, aluno.id]
    );

    return res.json({ mensagem: 'Cadastro ativado com sucesso. Agora você já pode fazer login.' });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: 'Erro interno ao ativar cadastro.' });
  }
}

// GET /api/alunos  (só coordenador)
async function listar(req, res) {
  try {
    const [linhas] = await pool.query(
      `SELECT a.id, a.matricula, a.nome_completo, a.data_nascimento, a.ativado,
              a.telefone, a.endereco, a.nome_responsavel, a.criado_em,
              a.turma_id, t.ano AS turma_ano, t.letra AS turma_letra
       FROM alunos a
       LEFT JOIN turmas t ON t.id = a.turma_id`
    );
    return res.json(linhas);
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: 'Erro interno ao listar alunos.' });
  }
}

// GET /api/alunos/:id  (coordenador ou o próprio aluno)
async function buscarPorId(req, res) {
  try {
    const [linhas] = await pool.query(
      `SELECT a.id, a.matricula, a.nome_completo, a.data_nascimento, a.ativado,
              a.telefone, a.endereco, a.nome_responsavel, a.criado_em,
              a.turma_id, t.ano AS turma_ano, t.letra AS turma_letra
       FROM alunos a
       LEFT JOIN turmas t ON t.id = a.turma_id
       WHERE a.id = ?`,
      [req.params.id]
    );
    if (linhas.length === 0) {
      return res.status(404).json({ erro: 'Aluno não encontrado.' });
    }
    return res.json(linhas[0]);
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: 'Erro interno ao buscar aluno.' });
  }
}

// PUT /api/alunos/:id  (só coordenador)
async function atualizar(req, res) {
  const { id } = req.params;

  const {
    nomeCompleto,
    dataNascimento,
    turmaId,
    telefone,
    endereco,
    nomeResponsavel,
  } = req.body;

  if (!nomeCompleto || !dataNascimento || !turmaId) {
    return res.status(400).json({
      erro: 'Nome, data de nascimento e turma são obrigatórios.',
    });
  }

  try {
    // Verifica se o aluno existe
    const [alunos] = await pool.query(
      'SELECT id FROM alunos WHERE id = ?',
      [id]
    );

    if (alunos.length === 0) {
      return res.status(404).json({
        erro: 'Aluno não encontrado.',
      });
    }

    // Verifica se a turma existe
    const [turmas] = await pool.query(
      'SELECT id FROM turmas WHERE id = ?',
      [turmaId]
    );

    if (turmas.length === 0) {
      return res.status(400).json({
        erro: 'Turma não encontrada.',
      });
    }

    await pool.query(
      `
      UPDATE alunos
      SET
        nome_completo = ?,
        data_nascimento = ?,
        turma_id = ?,
        telefone = ?,
        endereco = ?,
        nome_responsavel = ?
      WHERE id = ?
      `,
      [
        nomeCompleto.trim().toUpperCase(),
        dataNascimento,
        turmaId,
        telefone || null,
        endereco || null,
        nomeResponsavel || null,
        id,
      ]
    );

    return res.json({
      mensagem: 'Aluno atualizado com sucesso.',
    });
  } catch (erro) {
    console.error(erro);

    return res.status(500).json({
      erro: 'Erro interno ao atualizar aluno.',
    });
  }
}

// DELETE /api/alunos/:id  (só coordenador)
async function remover(req, res) {
  try {
    const [resultado] = await pool.query('DELETE FROM alunos WHERE id = ?', [req.params.id]);
    if (resultado.affectedRows === 0) {
      return res.status(404).json({ erro: 'Aluno não encontrado.' });
    }
    return res.json({ mensagem: 'Aluno removido com sucesso.' });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: 'Erro interno ao remover aluno.' });
  }
}

// GET /api/alunos/turma/:turmaId
// Lista os alunos de uma turma.

async function listarPorTurma(req, res) {
  const turmaId = Number(req.params.turmaId);
  const professorId = req.usuario.id;

  if (!Number.isInteger(turmaId) || turmaId <= 0) {
    return res.status(400).json({
      erro: 'ID da turma inválido.',
    });
  }

  try {
    const [vinculos] = await pool.query(
      `SELECT id
       FROM vinculos
       WHERE professor_id = ? AND turma_id = ?
       LIMIT 1`,
      [professorId, turmaId]
    );

    if (vinculos.length === 0) {
      return res.status(403).json({
        erro: 'Você não tem acesso a esta turma.',
      });
    }

    const [alunos] = await pool.query(
      `SELECT
        a.id,
        a.matricula,
        a.nome_completo,
        a.turma_id,
        t.ano AS turma_ano,
        t.letra AS turma_letra
       FROM alunos a
       INNER JOIN turmas t ON t.id = a.turma_id
       WHERE a.turma_id = ?
       ORDER BY a.nome_completo`,
      [turmaId]
    );

    return res.json(alunos);
  } catch (erro) {
    console.error(erro);

    return res.status(500).json({
      erro: 'Erro interno ao listar alunos da turma.',
    });
  }
}

// GET /api/alunos/minhas-disciplinas
// Lista disciplinas da turma do aluno autenticado, com resumo de frequência e notas.
async function listarMinhasDisciplinas(req, res) {
  try {
    const [alunos] = await pool.execute(
      `SELECT id, turma_id, nome_completo, matricula
       FROM alunos
       WHERE id = ?
       LIMIT 1`,
      [req.usuario.id],
    );

    if (alunos.length === 0 || !alunos[0].turma_id) {
      return res.status(404).json({
        erro: "Não foi possível encontrar sua turma.",
      });
    }

    const aluno = alunos[0];
    const turmaId = Number(aluno.turma_id);

    const [linhas] = await pool.execute(
      `SELECT
         d.id AS disciplina_id,
         d.nome AS disciplina,
         t.ano AS turma_ano,
         t.letra AS turma_letra,
         COALESCE(freq.total_aulas, 0) AS total_aulas,
         COALESCE(freq.faltas, 0) AS faltas,
         COALESCE(notas.soma_notas, 0) AS soma_notas,
         COALESCE(notas.soma_maximos, 0) AS soma_maximos,
         COALESCE(notas.notas_lancadas, 0) AS notas_lancadas,
         COALESCE(notas.total_avaliacoes, 0) AS total_avaliacoes,
          COALESCE(notas.bimestres_com_avaliacao, 0) AS bimestres_com_avaliacao
       FROM (
         SELECT DISTINCT disciplina_id
         FROM vinculos
         WHERE turma_id = ?
       ) materias
       JOIN disciplinas d
         ON d.id = materias.disciplina_id
       JOIN turmas t
         ON t.id = ?
       LEFT JOIN (
         SELECT
           c.disciplina_id,
           COALESCE(SUM(c.quantidade_aulas), 0) AS total_aulas,
           COALESCE(SUM(
             COALESCE(
               ca.faltas,
               CASE WHEN ca.presente = 0 THEN 1 ELSE 0 END,
               0
             )
           ), 0) AS faltas
         FROM chamadas c
         LEFT JOIN chamada_alunos ca
           ON ca.chamada_id = c.id
          AND ca.aluno_id = ?
         WHERE c.turma_id = ?
         GROUP BY c.disciplina_id
       ) freq
         ON freq.disciplina_id = d.id
       LEFT JOIN (
         SELECT
  av.disciplina_id,
  COALESCE(SUM(n.nota), 0) AS soma_notas,
  COALESCE(SUM(
    CASE WHEN n.nota IS NOT NULL THEN av.valor_maximo ELSE 0 END
  ), 0) AS soma_maximos,
  COUNT(DISTINCT CASE
    WHEN n.nota IS NOT NULL THEN av.id
  END) AS notas_lancadas,
  COUNT(DISTINCT av.id) AS total_avaliacoes,
  COUNT(DISTINCT av.bimestre) AS bimestres_com_avaliacao
FROM avaliacoes av
LEFT JOIN notas n
  ON n.avaliacao_id = av.id
 AND n.aluno_id = ?
WHERE av.turma_id = ?
  AND av.bimestre IN (1, 2, 3, 4)
GROUP BY av.disciplina_id
       ) notas
         ON notas.disciplina_id = d.id
       ORDER BY d.nome`,
      [turmaId, turmaId, aluno.id, turmaId, aluno.id, turmaId],
    );

    const [solicitacoes] = await pool.execute(
      "SELECT disciplina_id, status FROM solicitacoes_conselho WHERE aluno_id = ?",
      [aluno.id],
    );
    const statusConselho = new Map(
      solicitacoes.map((s) => [Number(s.disciplina_id), s.status]),
    );

    const [periodos] = await pool.execute(
      "SELECT aberto FROM periodo_conselho WHERE id = 1",
    );
    const periodoConselhoAberto = Number(periodos[0]?.aberto) === 1;


    const disciplinas = linhas.map((linha) => {
      const totalAulas = Number(linha.total_aulas);
      const faltas = Number(linha.faltas);
      const presencas = Math.max(0, totalAulas - faltas);

      const percentual =
        totalAulas === 0
          ? null
          : Number(((presencas / totalAulas) * 100).toFixed(2));

      const somaNotas = Number(linha.soma_notas);
      const somaMaximos = Number(linha.soma_maximos);

      const media =
        somaMaximos === 0
          ? null
          : Number(((somaNotas / somaMaximos) * 10).toFixed(2));

      let situacaoFrequencia = "SEM_REGISTROS";

      if (percentual !== null) {
        situacaoFrequencia =
          percentual >= 75 ? "DENTRO_DO_MINIMO" : "ABAIXO_DO_MINIMO";
      }

      const bimestresComAvaliacao =
        Number(linha.bimestres_com_avaliacao) || 0;
      const totalAvaliacoes = Number(linha.total_avaliacoes) || 0;
      const notasLancadas = Number(linha.notas_lancadas) || 0;

      const notasQuatroBimestresCompletas =
        bimestresComAvaliacao === 4 &&
        totalAvaliacoes > 0 &&
        notasLancadas === totalAvaliacoes;

      const reprovadoFrequencia =
        percentual !== null && percentual < 75;

      const reprovadoNota =
        notasQuatroBimestresCompletas &&
        media !== null &&
        media < 6;

      const podeSolicitarConselho =
        periodoConselhoAberto &&
        notasQuatroBimestresCompletas &&
        (reprovadoFrequencia || reprovadoNota);

      return {
        disciplina_id: Number(linha.disciplina_id),
        disciplina: linha.disciplina,
        turma_ano: Number(linha.turma_ano),
        turma_letra: linha.turma_letra,
        media,
        notas_lancadas: Number(linha.notas_lancadas),
        total_avaliacoes: Number(linha.total_avaliacoes),
        total_aulas: totalAulas,
        presencas,
        faltas,
        percentual,
        situacao_frequencia: situacaoFrequencia,
        periodo_conselho_aberto: periodoConselhoAberto,
        notas_quatro_bimestres_completas: notasQuatroBimestresCompletas,
        bimestres_com_avaliacao: bimestresComAvaliacao,
        reprovado_frequencia: reprovadoFrequencia,
        reprovado_nota: reprovadoNota,
        pode_solicitar_conselho: podeSolicitarConselho,
        conselho_status: statusConselho.get(Number(linha.disciplina_id)) || null,
      }
    });

    return res.json({ aluno, disciplinas });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({
      erro: "Erro ao carregar suas disciplinas.",
    });
  }
}

// GET /api/alunos/minhas-disciplinas/:disciplinaId/desempenho
// Retorna somente o desempenho do aluno autenticado.
async function obterMeuDesempenho(req, res) {
  const disciplinaId = Number(req.params.disciplinaId);

  if (!Number.isInteger(disciplinaId) || disciplinaId <= 0) {
    return res.status(400).json({ erro: "Disciplina inválida." });
  }

  try {
    const [alunos] = await pool.execute(
      `SELECT id, turma_id, nome_completo, matricula
       FROM alunos
       WHERE id = ?
       LIMIT 1`,
      [req.usuario.id],
    );

    if (alunos.length === 0 || !alunos[0].turma_id) {
      return res.status(404).json({ erro: "Aluno ou turma não encontrados." });
    }

    const aluno = alunos[0];
    const turmaId = Number(aluno.turma_id);

    const [disciplinas] = await pool.execute(
      `SELECT d.id, d.nome, t.ano, t.letra
       FROM disciplinas d
       JOIN vinculos v
         ON v.disciplina_id = d.id
        AND v.turma_id = ?
       JOIN turmas t
         ON t.id = v.turma_id
       WHERE d.id = ?
       LIMIT 1`,
      [turmaId, disciplinaId],
    );

    if (disciplinas.length === 0) {
      return res.status(404).json({
        erro: "Esta disciplina não está vinculada à sua turma.",
      });
    }

    const [avaliacoes] = await pool.execute(
      `SELECT
         av.id AS avaliacao_id,
         av.bimestre,
         av.titulo,
         av.tipo,
         DATE_FORMAT(av.data_avaliacao, '%Y-%m-%d') AS data_avaliacao,
         av.valor_maximo,
         n.nota
       FROM avaliacoes av
       LEFT JOIN notas n
         ON n.avaliacao_id = av.id
        AND n.aluno_id = ?
       WHERE av.turma_id = ?
         AND av.disciplina_id = ?
       ORDER BY av.bimestre, av.data_avaliacao, av.id`,
      [aluno.id, turmaId, disciplinaId],
    );

    const mapaBimestres = new Map();

    for (const linha of avaliacoes) {
      const numero = Number(linha.bimestre) || 0;

      if (!mapaBimestres.has(numero)) {
        mapaBimestres.set(numero, []);
      }

      mapaBimestres.get(numero).push({
        avaliacao_id: Number(linha.avaliacao_id),
        titulo: linha.titulo,
        tipo: linha.tipo,
        data_avaliacao: linha.data_avaliacao,
        valor_maximo: Number(linha.valor_maximo),
        nota: linha.nota == null ? null : Number(linha.nota),
      });
    }

    const bimestres = [...mapaBimestres.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([numero, lista]) => {
        const comNota = lista.filter((item) => item.nota !== null);
        const somaNotas = comNota.reduce((total, item) => total + item.nota, 0);
        const somaMaximos = comNota.reduce(
          (total, item) => total + item.valor_maximo,
          0,
        );

        return {
          bimestre: numero,
          media:
            somaMaximos > 0
              ? Number(((somaNotas / somaMaximos) * 10).toFixed(2))
              : null,
          avaliacoes: lista,
        };
      });

    const [frequencias] = await pool.execute(
      `SELECT
         COALESCE(SUM(c.quantidade_aulas), 0) AS total_aulas,
         COALESCE(SUM(
           COALESCE(
             ca.faltas,
             CASE WHEN ca.presente = 0 THEN 1 ELSE 0 END,
             0
           )
         ), 0) AS faltas
       FROM chamadas c
       LEFT JOIN chamada_alunos ca
         ON ca.chamada_id = c.id
        AND ca.aluno_id = ?
       WHERE c.turma_id = ?
         AND c.disciplina_id = ?`,
      [aluno.id, turmaId, disciplinaId],
    );

    const totalAulas = Number(frequencias[0].total_aulas);
    const faltas = Number(frequencias[0].faltas);
    const presencas = Math.max(0, totalAulas - faltas);

    const percentual =
      totalAulas === 0
        ? null
        : Number(((presencas / totalAulas) * 100).toFixed(2));

    let situacao = "SEM_REGISTROS";

    if (percentual !== null) {
      situacao = percentual >= 75 ? "DENTRO_DO_MINIMO" : "ABAIXO_DO_MINIMO";
    }

    return res.json({
      aluno: {
        id: Number(aluno.id),
        nome_completo: aluno.nome_completo,
        matricula: aluno.matricula,
      },
      disciplina: {
        disciplina_id: Number(disciplinas[0].id),
        nome: disciplinas[0].nome,
        turma_ano: Number(disciplinas[0].ano),
        turma_letra: disciplinas[0].letra,
      },
      bimestres,
      frequencia: {
        total_aulas: totalAulas,
        presencas,
        faltas,
        percentual,
        situacao,
      },
    });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({
      erro: "Erro ao carregar seu desempenho.",
    });
  }
}

async function solicitarConselho(req, res) {
  const disciplinaId = Number(req.params.disciplinaId);
  const justificativa =
    typeof req.body?.justificativa === "string"
      ? req.body.justificativa.trim()
      : "";

  if (!Number.isInteger(disciplinaId) || disciplinaId <= 0) {
    return res.status(400).json({ erro: "Disciplina inválida." });
  }

  if (justificativa.length < 10 || justificativa.length > 500) {
    return res.status(400).json({
      erro: "A justificativa deve ter entre 10 e 500 caracteres.",
    });
  }

  let conexao;
  let transacaoIniciada = false;

  try {
    conexao = await pool.getConnection();
    await conexao.beginTransaction();
    transacaoIniciada = true;

    const [alunos] = await conexao.execute(
      "SELECT id, turma_id FROM alunos WHERE id = ? LIMIT 1",
      [req.usuario.id],
    );
    const aluno = alunos[0];

    if (!aluno || !aluno.turma_id) {
      await conexao.rollback();
      transacaoIniciada = false;
      return res.status(404).json({
        erro: "Aluno ou turma não encontrados.",
      });
    }

    const turmaId = Number(aluno.turma_id);

    const [vinculos] = await conexao.execute(
      `SELECT id
       FROM vinculos
       WHERE turma_id = ? AND disciplina_id = ?
       LIMIT 1`,
      [turmaId, disciplinaId],
    );

    if (vinculos.length === 0) {
      await conexao.rollback();
      transacaoIniciada = false;
      return res.status(404).json({
        erro: "Disciplina não encontrada na sua turma.",
      });
    }

    const [periodos] = await conexao.execute(
      `SELECT aberto
       FROM periodo_conselho
       WHERE id = 1
       FOR UPDATE`,
    );

    if (!periodos.length || Number(periodos[0].aberto) !== 1) {
      await conexao.rollback();
      transacaoIniciada = false;
      return res.status(403).json({
        erro: "O período de solicitação de conselho está encerrado.",
      });
    }

    const [notas] = await conexao.execute(
      `SELECT
         COUNT(DISTINCT av.bimestre) AS bimestres_com_avaliacao,
         COUNT(DISTINCT av.id) AS total_avaliacoes,
         COUNT(DISTINCT CASE
           WHEN n.nota IS NOT NULL THEN av.id
         END) AS notas_lancadas,
         COALESCE(SUM(n.nota), 0) AS soma_notas,
         COALESCE(SUM(
           CASE WHEN n.nota IS NOT NULL THEN av.valor_maximo ELSE 0 END
         ), 0) AS soma_maximos
       FROM avaliacoes av
       LEFT JOIN notas n
         ON n.avaliacao_id = av.id
        AND n.aluno_id = ?
       WHERE av.turma_id = ?
         AND av.disciplina_id = ?
         AND av.bimestre IN (1, 2, 3, 4)`,
      [aluno.id, turmaId, disciplinaId],
    );

    const bimestresComAvaliacao =
      Number(notas[0].bimestres_com_avaliacao);
    const totalAvaliacoes = Number(notas[0].total_avaliacoes);
    const notasLancadas = Number(notas[0].notas_lancadas);

    const notasCompletas =
      bimestresComAvaliacao === 4 &&
      totalAvaliacoes > 0 &&
      notasLancadas === totalAvaliacoes;

    if (!notasCompletas) {
      await conexao.rollback();
      transacaoIniciada = false;
      return res.status(403).json({
        erro: "É necessário haver avaliações nos quatro bimestres e todas as suas notas devem estar lançadas.",
      });
    }

    const somaMaximos = Number(notas[0].soma_maximos);
    const media =
      somaMaximos > 0
        ? (Number(notas[0].soma_notas) / somaMaximos) * 10
        : null;

    const [frequencias] = await conexao.execute(
      `SELECT
         COALESCE(SUM(c.quantidade_aulas), 0) AS total_aulas,
         COALESCE(SUM(
           COALESCE(
             ca.faltas,
             CASE WHEN ca.presente = 0 THEN 1 ELSE 0 END,
             0
           )
         ), 0) AS faltas
       FROM chamadas c
       LEFT JOIN chamada_alunos ca
         ON ca.chamada_id = c.id
        AND ca.aluno_id = ?
       WHERE c.turma_id = ?
         AND c.disciplina_id = ?`,
      [aluno.id, turmaId, disciplinaId],
    );

    const totalAulas = Number(frequencias[0].total_aulas);
    const faltas = Number(frequencias[0].faltas);
    const percentual =
      totalAulas > 0
        ? ((totalAulas - faltas) / totalAulas) * 100
        : null;

    const reprovadoFrequencia =
      percentual !== null && percentual < 75;
    const reprovadoNota =
      media !== null && media < 6;

    if (!reprovadoFrequencia && !reprovadoNota) {
      await conexao.rollback();
      transacaoIniciada = false;
      return res.status(400).json({
        erro: "Você só pode solicitar conselho se sua média estiver abaixo de 6 ou sua frequência abaixo de 75%.",
      });
    }

    const motivo =
      reprovadoFrequencia && reprovadoNota
        ? "AMBOS"
        : reprovadoFrequencia
          ? "FREQUENCIA"
          : "NOTA";

    const [resultado] = await conexao.execute(
      `INSERT INTO solicitacoes_conselho
         (aluno_id, disciplina_id, motivo, justificativa)
       VALUES (?, ?, ?, ?)`,
      [aluno.id, disciplinaId, motivo, justificativa],
    );

    await conexao.commit();
    transacaoIniciada = false;

    return res.status(201).json({
      mensagem: "Conselho de classe solicitado.",
      id: resultado.insertId,
      motivo,
    });
  } catch (erro) {
    if (conexao && transacaoIniciada) {
      await conexao.rollback();
    }

    if (erro.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        erro: "Você já solicitou conselho para esta disciplina.",
      });
    }

    console.error(erro);
    return res.status(500).json({
      erro: "Erro ao solicitar o conselho.",
    });
  } finally {
    if (conexao) conexao.release();
  }
}

// DELETE /api/alunos/minhas-disciplinas/:disciplinaId/solicitar-conselho
async function cancelarConselho(req, res) {
  const disciplinaId = Number(req.params.disciplinaId);

  if (!Number.isInteger(disciplinaId) || disciplinaId <= 0) {
    return res.status(400).json({ erro: "Disciplina inválida." });
  }

  try {
    const [resultado] = await pool.execute(
      `DELETE FROM solicitacoes_conselho
       WHERE aluno_id = ? AND disciplina_id = ? AND status = 'PENDENTE'`,
      [req.usuario.id, disciplinaId],
    );

    if (resultado.affectedRows === 0) {
      return res.status(409).json({
        erro: "Não há pedido pendente para cancelar.",
      });
    }

    return res.json({ mensagem: "Pedido de conselho cancelado." });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: "Erro ao cancelar o pedido." });
  }
}

// GET /api/alunos/perfil
async function obterMeuPerfil(req, res) {
  try {
    const [linhas] = await pool.execute(
      `SELECT a.id, a.matricula, a.nome_completo, a.data_nascimento,
              a.telefone, a.endereco, a.nome_responsavel,
              t.ano AS turma_ano, t.letra AS turma_letra
       FROM alunos a
       LEFT JOIN turmas t ON t.id = a.turma_id
       WHERE a.id = ?
       LIMIT 1`,
      [req.usuario.id],
    );

    if (linhas.length === 0) {
      return res.status(404).json({ erro: "Aluno não encontrado." });
    }

    return res.json(linhas[0]);
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: "Erro ao carregar o perfil." });
  }
}

async function atualizarMeuTelefone(req, res) {
  const telefone =
    typeof req.body?.telefone === "string"
      ? req.body.telefone.trim()
      : "";

  if (telefone.length > 30) {
    return res.status(400).json({
      erro: "O telefone deve ter no máximo 30 caracteres.",
    });
  }

  try {
    const [resultado] = await pool.execute(
      "UPDATE alunos SET telefone = ? WHERE id = ?",
      [telefone || null, req.usuario.id],
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({ erro: "Aluno não encontrado." });
    }

    return res.json({
      mensagem: "Telefone atualizado com sucesso.",
      telefone: telefone || null,
    });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: "Erro ao atualizar o telefone." });
  }
}

module.exports = { preCadastrar, ativar, listar, listarPorTurma, buscarPorId, atualizar, remover, listarMinhasDisciplinas, obterMeuDesempenho, solicitarConselho, cancelarConselho, obterMeuPerfil, atualizarMeuTelefone };