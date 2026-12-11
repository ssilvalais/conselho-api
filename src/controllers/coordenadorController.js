require('dotenv').config();

const bcrypt = require('bcryptjs');

const pool = require('../config/db');


// POST /api/coordenadores/cadastro
// Cadastro do próprio coordenador

async function cadastrar(req, res) {
  const { nomeCompleto, email, chaveAcesso, senha } = req.body;

  if (!nomeCompleto || !email || !chaveAcesso || !senha) {
    return res.status(400).json({
      erro: 'Preencha todos os campos.',
    });
  }

  if (!email.toLowerCase().endsWith('@coordenador.com')) {
    return res.status(400).json({
      erro: 'O email de coordenador deve terminar com "@coordenador.com".',
    });
  }

  if (chaveAcesso !== process.env.CHAVE_COORDENADOR) {
    return res.status(403).json({
      erro: 'Chave de acesso inválida.',
    });
  }

  if (senha.length < 6) {
    return res.status(400).json({
      erro: 'A senha deve ter pelo menos 6 caracteres.',
    });
  }

  try {
    const [existentes] = await pool.query(
      'SELECT id FROM coordenadores WHERE email = ?',
      [email.toLowerCase()]
    );

    if (existentes.length > 0) {
      return res.status(409).json({
        erro: 'Já existe um coordenador com esse email.',
      });
    }

    const senhaHash = await bcrypt.hash(senha, 10);

    const [resultado] = await pool.query(
      `
      INSERT INTO coordenadores
      (nome_completo, email, senha_hash)
      VALUES (?, ?, ?)
      `,
      [
        nomeCompleto.trim(),
        email.toLowerCase(),
        senhaHash,
      ]
    );

    return res.status(201).json({
      mensagem: 'Coordenador cadastrado com sucesso.',
      id: resultado.insertId,
    });
  } catch (erro) {
    console.error(erro);

    return res.status(500).json({
      erro: 'Erro interno ao cadastrar coordenador.',
    });
  }
}


// GET /api/coordenadores
// Lista coordenadores

async function listar(req, res) {
  try {
    const [linhas] = await pool.query(
      `
      SELECT
        id,
        nome_completo,
        email,
        telefone,
        foto_url,
        criado_em
      FROM coordenadores
      `
    );

    return res.json(linhas);
  } catch (erro) {
    console.error(erro);

    return res.status(500).json({
      erro: 'Erro interno ao listar coordenadores.',
    });
  }
}


// GET /api/coordenadores/perfil
// Busca o próprio perfil

async function buscarPerfil(req, res) {
  try {
    const [linhas] = await pool.query(
      `
      SELECT
        id,
        nome_completo,
        email,
        telefone,
        foto_url,
        criado_em
      FROM coordenadores
      WHERE id = ?
      `,
      [req.usuario.id]
    );

    if (linhas.length === 0) {
      return res.status(404).json({
        erro: 'Coordenador não encontrado.',
      });
    }

    return res.json(linhas[0]);
  } catch (erro) {
    console.error(erro);

    return res.status(500).json({
      erro: 'Erro interno ao buscar perfil.',
    });
  }
}


// PUT /api/coordenadores/perfil
// Atualiza o próprio perfil

async function atualizarPerfil(req, res) {
  const {
    telefone,
    fotoUrl,
  } = req.body;

  try {
    const [resultado] = await pool.query(
      `
      UPDATE coordenadores
      SET
        telefone = ?,
        foto_url = ?
      WHERE id = ?
      `,
      [
        telefone || null,
        fotoUrl || null,
        req.usuario.id,
      ]
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({
        erro: 'Coordenador não encontrado.',
      });
    }

    return res.json({
      mensagem: 'Perfil atualizado com sucesso.',
    });
  } catch (erro) {
    console.error(erro);

    return res.status(500).json({
      erro: 'Erro interno ao atualizar perfil.',
    });
  }
}

// GET /api/coordenadores/conselhos?status=PENDENTE|DECIDIDOS
async function listarConselhos(req, res) {
  const decididos = req.query.status === 'DECIDIDOS';

  try {
    const [linhas] = await pool.query(
      `SELECT sc.id, sc.motivo, sc.status, sc.criado_em,
              a.nome_completo AS aluno, a.matricula,
              CONCAT(t.ano, 'º ', t.letra) AS turma,
              d.nome AS disciplina
       FROM solicitacoes_conselho sc
       JOIN alunos a ON a.id = sc.aluno_id
       JOIN turmas t ON t.id = a.turma_id
       JOIN disciplinas d ON d.id = sc.disciplina_id
       WHERE sc.status ${decididos ? "<> 'PENDENTE'" : "= 'PENDENTE'"}
       ORDER BY sc.criado_em DESC`
    );
    return res.json(linhas);
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: 'Erro ao listar os conselhos.' });
  }
}

// GET /api/coordenadores/conselhos/:id
async function obterConselho(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ erro: 'Pedido inválido.' });
  }

  try {
    const [pedidos] = await pool.query(
      `SELECT sc.id, sc.motivo, sc.status, sc.disciplina_id, sc.justificativa,
              a.nome_completo AS aluno, a.matricula, a.turma_id,
              CONCAT(t.ano, 'º ', t.letra) AS turma,
              d.nome AS disciplina
       FROM solicitacoes_conselho sc
       JOIN alunos a ON a.id = sc.aluno_id
       JOIN turmas t ON t.id = a.turma_id
       JOIN disciplinas d ON d.id = sc.disciplina_id
       WHERE sc.id = ?`,
      [id]
    );
    if (pedidos.length === 0) {
      return res.status(404).json({ erro: 'Pedido não encontrado.' });
    }
    const pedido = pedidos[0];

    const [professores] = await pool.query(
      `SELECT DISTINCT p.id, p.nome_completo, vc.voto
       FROM vinculos v
       JOIN professores p ON p.id = v.professor_id
       LEFT JOIN votos_conselho vc
         ON vc.professor_id = p.id AND vc.solicitacao_id = ?
       WHERE v.turma_id = ?
       ORDER BY p.nome_completo`,
      [id, pedido.turma_id]
    );


    return res.json({ ...pedido, professores });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: 'Erro ao buscar o pedido.' });
  }
}

// POST /api/coordenadores/conselhos/:id/decisao  { votos: [{professor_id, voto}] }
async function decidirConselho(req, res) {
  const id = Number(req.params.id);
  const votos = req.body?.votos;

  if (!Number.isInteger(id) || id <= 0 || !Array.isArray(votos) || votos.length === 0) {
    return res.status(400).json({ erro: 'Informe os votos dos professores.' });
  }

  const valido = votos.every(
    (v) => Number.isInteger(Number(v.professor_id)) && ['SIM', 'NAO'].includes(v.voto)
  );
  if (!valido) {
    return res.status(400).json({ erro: 'Votos inválidos.' });
  }

  const conexao = await pool.getConnection();

  try {
    await conexao.beginTransaction();

    const [pedidos] = await conexao.query(
      `SELECT sc.id, sc.status, a.turma_id
       FROM solicitacoes_conselho sc
       JOIN alunos a ON a.id = sc.aluno_id
       WHERE sc.id = ? FOR UPDATE`,
      [id]
    );
    if (pedidos.length === 0) {
      await conexao.rollback();
      return res.status(404).json({ erro: 'Pedido não encontrado.' });
    }
    if (pedidos[0].status !== 'PENDENTE') {
      await conexao.rollback();
      return res.status(409).json({ erro: 'Este pedido já foi decidido.' });
    }

    const [profs] = await conexao.query(
      'SELECT DISTINCT professor_id FROM vinculos WHERE turma_id = ?',
      [pedidos[0].turma_id]
    );
    const esperados = new Set(profs.map((p) => Number(p.professor_id)));
    const recebidos = new Set(votos.map((v) => Number(v.professor_id)));

    const completo =
      esperados.size === recebidos.size && [...esperados].every((p) => recebidos.has(p));
    if (!completo) {
      await conexao.rollback();
      return res.status(400).json({ erro: 'Registre o voto de todos os professores da turma.' });
    }

    for (const v of votos) {
      await conexao.query(
        `INSERT INTO votos_conselho (solicitacao_id, professor_id, voto)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE voto = VALUES(voto)`,
        [id, Number(v.professor_id), v.voto]
      );
    }

    const sim = votos.filter((v) => v.voto === 'SIM').length;
    const nao = votos.length - sim;
    const status = sim > nao ? 'APROVADO' : 'REPROVADO';

    await conexao.query(
      'UPDATE solicitacoes_conselho SET status = ?, decidido_em = NOW(), coordenador_id = ? WHERE id = ?',
      [status, req.usuario.id, id]
    );

    await conexao.commit();
    return res.json({ mensagem: 'Decisão registrada.', status, sim, nao });
  } catch (erro) {
    await conexao.rollback();
    console.error(erro);
    return res.status(500).json({ erro: 'Erro ao registrar a decisão.' });
  } finally {
    conexao.release();
  }
}

// POST /api/coordenadores/fechamentos/reabrir  { turma_id, disciplina_id }
async function reabrirDisciplina(req, res) {
  const turmaId = Number(req.body?.turma_id);
  const disciplinaId = Number(req.body?.disciplina_id);

  if (!Number.isInteger(turmaId) || turmaId <= 0 || !Number.isInteger(disciplinaId) || disciplinaId <= 0) {
    return res.status(400).json({ erro: 'Turma ou disciplina inválida.' });
  }

  try {
    await pool.query(
      'DELETE FROM fechamentos_disciplina WHERE turma_id = ? AND disciplina_id = ?',
      [turmaId, disciplinaId]
    );
    return res.json({ mensagem: 'Disciplina reaberta.' });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: 'Erro ao reabrir a disciplina.' });
  }
}

// GET /api/coordenadores/fechamentos
async function listarFechamentos(req, res) {
  try {
    const [linhas] = await pool.query(
      `SELECT fd.id, fd.turma_id, fd.disciplina_id, fd.fechado_em,
              CONCAT(t.ano, 'º ', t.letra) AS turma,
              d.nome AS disciplina,
              p.nome_completo AS professor
       FROM fechamentos_disciplina fd
       JOIN turmas t ON t.id = fd.turma_id
       JOIN disciplinas d ON d.id = fd.disciplina_id
       LEFT JOIN professores p ON p.id = fd.professor_id
       ORDER BY fd.fechado_em DESC`
    );
    return res.json(linhas);
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: 'Erro ao listar fechamentos.' });
  }
}

// DELETE /api/coordenadores/fechamentos/:id
async function excluirFechamento(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ erro: 'ID inválido.' });
  }
  try {
    const [result] = await pool.query(
      'DELETE FROM fechamentos_disciplina WHERE id = ?',
      [id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ erro: 'Fechamento não encontrado.' });
    }
    return res.json({ mensagem: 'Disciplina reaberta.' });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: 'Erro ao reabrir a disciplina.' });
  }
}

async function obterPeriodoConselho(req, res) {
  try {
    const [linhas] = await pool.query(
      `SELECT aberto, aberto_em, encerrado_em
       FROM periodo_conselho
       WHERE id = 1`,
    );

    if (linhas.length === 0) {
      return res.status(500).json({
        erro: "O período de conselho não foi inicializado no banco.",
      });
    }

    return res.json(linhas[0]);
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({
      erro: "Erro ao consultar o período de conselho.",
    });
  }
}

async function alterarPeriodoConselho(req, res) {
  const aberto = req.body?.aberto;

  if (typeof aberto !== "boolean") {
    return res.status(400).json({
      erro: "Informe aberto como true ou false.",
    });
  }

  try {
    const [resultado] = aberto
      ? await pool.query(
          `UPDATE periodo_conselho
           SET aberto = 1,
               aberto_por = ?,
               aberto_em = NOW(),
               encerrado_em = NULL
           WHERE id = 1`,
          [req.usuario.id],
        )
      : await pool.query(
          `UPDATE periodo_conselho
           SET aberto = 0,
               encerrado_em = NOW()
           WHERE id = 1`,
        );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({
        erro: "O registro do período não existe no banco.",
      });
    }

    return res.json({
      mensagem: aberto
        ? "Período de conselho aberto."
        : "Período de conselho encerrado.",
      aberto,
    });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({
      erro: "Erro ao alterar o período de conselho.",
    });
  }
}


module.exports = {cadastrar,listar,buscarPerfil,atualizarPerfil,listarConselhos,obterConselho,decidirConselho,reabrirDisciplina,listarFechamentos,excluirFechamento, obterPeriodoConselho, alterarPeriodoConselho,};