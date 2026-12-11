const express = require("express");
const router = express.Router();

const { preCadastrar, ativar, listar, listarPorTurma, buscarPorId, atualizar, remover, listarMinhasDisciplinas, obterMeuDesempenho, solicitarConselho, cancelarConselho, obterMeuPerfil, atualizarMeuTelefone } = require("../controllers/alunoController");

const { autenticar, somenteCoordenador, somenteProfessor, somenteAluno, } = require("../middlewares/auth");

// POST /api/alunos/pre-cadastro
router.post("/pre-cadastro", autenticar, somenteCoordenador, preCadastrar);

// POST /api/alunos/ativar
router.post("/ativar", ativar);

// GET /api/alunos
router.get("/", autenticar, somenteCoordenador, listar);

// GET /api/alunos/turma/:turmaId
// super importante!!
router.get("/turma/:turmaId", autenticar, somenteProfessor, listarPorTurma);

router.get("/minhas-disciplinas", autenticar, somenteAluno, listarMinhasDisciplinas,);

router.get("/minhas-disciplinas/:disciplinaId/desempenho", autenticar, somenteAluno, obterMeuDesempenho,);

router.delete("/minhas-disciplinas/:disciplinaId/solicitar-conselho",autenticar,somenteAluno,cancelarConselho,);

router.get("/perfil", autenticar, somenteAluno, obterMeuPerfil);

router.put(
  "/perfil/telefone",
  autenticar,
  somenteAluno,
  atualizarMeuTelefone,
);

// GET /api/alunos/:id
router.get("/:id", autenticar, buscarPorId);

// PUT /api/alunos/:id
router.put("/:id", autenticar, somenteCoordenador, atualizar);

// DELETE /api/alunos/:id
router.delete("/:id", autenticar, somenteCoordenador, remover);

router.post("/minhas-disciplinas/:disciplinaId/solicitar-conselho",autenticar,somenteAluno,solicitarConselho,);

module.exports = router;
