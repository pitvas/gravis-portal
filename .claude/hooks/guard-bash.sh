#!/bin/bash
# PreToolUse-хук для Bash: страховка git-флоу и секретов.
#
# Branch protection на GitHub недоступна (приватный репозиторий на free-плане),
# поэтому правила «в dev — только через PR, в main — только из dev» держим здесь.
# Это страховка от ошибок агента, а не граница безопасности: человек в терминале
# хук не проходит, а команды вида `cd другой-репо && git push` разбираются
# по cwd из входа хука.
#
# Основа — скрипт из скилла git-guardrails-claude-code, но там запрещён любой
# `git push`, а наш флоу требует пушить feature-ветки.
#
# Протокол: exit 2 + сообщение в stderr — Claude Code блокирует команду
# и показывает агенту причину. exit 0 — команда разрешена.

INPUT=$(cat)
COMMAND=$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty')
CWD=$(printf '%s' "$INPUT" | jq -r '.cwd // empty')
[ -z "$COMMAND" ] && exit 0

block() {
  echo "BLOCKED: $1. Флоу: ветка от dev → push ветки → PR в dev → merge → PR dev → main. Команда: $COMMAND" >&2
  exit 2
}

current_branch() {
  git -C "${CWD:-.}" branch --show-current 2>/dev/null
}

# Режем составную команду на сегменты по &&, ||, ; и |, чтобы, например,
# `--base dev` из `gh pr create` не принимался за refspec соседнего `git push`.
SEGMENTS=$(printf '%s\n' "$COMMAND" | sed -E 's/(&&|\|\||;|\|)/\n/g')

while IFS= read -r SEG; do
  # `cd <dir>` внутри составной команды меняет репозиторий для следующих сегментов:
  # без этого `cd ../gravis-api && gh pr merge 6` проверялся бы по PR #6 портала.
  if [[ "$SEG" =~ ^[[:space:]]*cd[[:space:]]+([^[:space:]]+) ]]; then
    DIR="${BASH_REMATCH[1]}"
    DIR="${DIR%\"}"; DIR="${DIR#\"}"; DIR="${DIR%\'}"; DIR="${DIR#\'}"
    [[ "$DIR" != /* ]] && DIR="${CWD:-$PWD}/$DIR"
    [ -d "$DIR" ] && CWD=$(cd "$DIR" && pwd)
    continue
  fi

  # 1. Разрушающие git-команды: теряют незакоммиченную работу или историю.
  echo "$SEG" | grep -qE 'git reset --hard' && block 'git reset --hard запрещён'
  echo "$SEG" | grep -qE 'git clean -[a-zA-Z]*f' && block 'git clean -f запрещён'
  echo "$SEG" | grep -qE 'git branch -D' && block 'git branch -D запрещён'
  echo "$SEG" | grep -qE 'git (checkout|restore)( --)? \.( |$)' && block 'массовый откат файлов запрещён'

  # 2. git push: без force и никогда напрямую в dev/main.
  if echo "$SEG" | grep -qE 'git push'; then
    echo "$SEG" | grep -qE -- '--force|--force-with-lease|(^| )-f( |$)' && block 'force-push запрещён'
    # Явная защищённая ветка в refspec: `origin dev`, `HEAD:main`, `:dev`, `refs/heads/main`.
    echo "$SEG" | grep -qE '([ :]|refs/heads/)(dev|main)( |$)' && block 'прямой push в dev/main запрещён'
    # push без refspec, когда текущая ветка — dev или main.
    BRANCH=$(current_branch)
    if [ "$BRANCH" = "dev" ] || [ "$BRANCH" = "main" ]; then
      block "push с ветки $BRANCH запрещён"
    fi
  fi

  # 3. PR в main — только из dev.
  if echo "$SEG" | grep -qE 'gh pr create' && echo "$SEG" | grep -qE -- '(--base|-B)[ =]main( |$)'; then
    HEAD_BRANCH=$(echo "$SEG" | sed -nE 's/.*(--head|-H)[ =]([^ ]+).*/\2/p')
    [ -z "$HEAD_BRANCH" ] && HEAD_BRANCH=$(current_branch)
    [ "$HEAD_BRANCH" != "dev" ] && block "PR в main можно открыть только из dev (сейчас: ${HEAD_BRANCH:-?})"
  fi
  echo "$SEG" | grep -qE 'gh pr edit' && echo "$SEG" | grep -qE -- '(--base|-B)[ =]main( |$)' \
    && block 'перенацеливание PR на main запрещено'

  # 4. Merge PR: если цель — main, источник обязан быть dev.
  if echo "$SEG" | grep -qE 'gh pr merge'; then
    PR=$(echo "$SEG" | sed -nE 's/.*gh pr merge[^0-9]*([0-9]+).*/\1/p')
    REPO=$(echo "$SEG" | sed -nE 's/.*(--repo|-R)[ =]([^ ]+).*/\2/p')
    if [ -n "$PR" ]; then
      REFS=$(cd "${CWD:-.}" && gh pr view "$PR" ${REPO:+--repo "$REPO"} \
        --json baseRefName,headRefName -q '.baseRefName + " " + .headRefName' 2>/dev/null)
      BASE=${REFS%% *}
      HEAD=${REFS##* }
      [ "$BASE" = "main" ] && [ "$HEAD" != "dev" ] && block "PR #$PR: в main мёржится только dev (источник: $HEAD)"
    fi
  fi

  # 5. Секреты: не читать и не копировать настоящие .env-файлы.
  #    .env.example и .env.test разрешены — в них нет секретов. Проверяем только
  #    читающие/копирующие команды, иначе ложно срабатывали бы, например,
  #    сообщения коммитов, где просто упомянут .env.
  FIRST=$(echo "$SEG" | sed -E 's/^[[:space:]]*(sudo[[:space:]]+)?//' | awk '{print $1}')
  case "$FIRST" in
    cat|less|more|head|tail|source|.|grep|egrep|rg|sed|awk|cp|mv|scp|rsync|strings|xxd|od|base64|bat|diff|sort|nano|vim|vi|code|open|tee)
      echo "$SEG" | grep -qE "(^|[[:space:]/'\"=<])\.env(\.(local|production|prod|development|dev))?([[:space:]'\"]|$)" \
        && block 'доступ к .env с секретами запрещён (используйте .env.example)'
      ;;
  esac
done <<< "$SEGMENTS"

exit 0
