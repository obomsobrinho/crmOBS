import DefinirSenha from "@/components/DefinirSenha";

// Quem abre o link do e-mail (cadastro, convite ou "esqueci minha senha") cria a
// própria senha aqui. A tela mora em `components/DefinirSenha.tsx` para o
// `/design/definir-senha` mostrar a mesma, sem sessão.
export default function DefinirSenhaPage() {
  return <DefinirSenha />;
}
