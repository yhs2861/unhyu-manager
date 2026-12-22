# 운휴매니저 자동백업 시제품

운영용이 아닙니다. 기존 GitHub Pages 배포는 변경하지 않으며 기본 빌드에서 백업 기능이 꺼집니다. 개발용 환경 변수 세 개와 별도 테스트 서버가 모두 있어야 켜집니다.

## 테스트 환경 설정
1. 운영 기록이 없는 별도 Supabase 테스트 프로젝트에서 SQL migration을 적용합니다. 초대 방식 테스트 이메일 계정 두 개를 생성합니다. 이메일 템플릿은 링크가 아닌 `{{ .Token }}`을 보내도록 구성합니다.
2. 테스트 빌드에만 `VITE_ENABLE_CLOUD_BACKUP_PROTOTYPE=true`, `VITE_CLOUD_BACKUP_URL`, `VITE_CLOUD_BACKUP_PUBLISHABLE_KEY`를 설정합니다. 브라우저에 서버용 키를 넣지 않습니다. 테스트 환경에는 가짜 기록만 넣습니다.
3. 원래 기기에서 이메일 로그인 → 백업 켜기 → 마지막 성공 시각 확인. 새 기기에서 동일 계정 로그인 → 백업 조회 → 선택해 복원. 새 기기에서는 사용자가 다시 켜기 전에는 자동으로 올리지 않습니다.

## 확인할 동작
- 동의 전에는 자동 업로드하지 않습니다. 로그인해도 새 폰의 빈 데이터가 이전 백업을 덮어쓰지 않습니다.
- 수정 후에는 새 스냅숏을 추가합니다. 연결이 끊기면 폰에서 계속 입력하고 앱을 다시 열거나 앱이 열린 상태에서 연결되면 재시도합니다. 로그인 만료, 오프라인 또는 앱이 완전히 닫힌 동안에는 백업 성공을 가정하지 않습니다.
- 계정별 행 접근 정책을 적용합니다. 서버 운영자 권한, 보관 기간, 삭제·계정 복구 정책은 별도로 정해야 합니다.
- 실제 배포 전에는 별도 프로젝트에서 이메일 발송, iOS Safari/홈 화면 및 Android Chrome/홈 화면 복원, 오류 시 수동 복구, 관리자·비용·서버 백업 정책을 점검합니다. 이 시제품은 운영 데이터나 외부 프로젝트에 연결하지 않습니다.

## 로컬 검증 재현
격리된 개발 폴더에 브라우저 및 Postgres 테스트 도구를 설치합니다. 이때 앱 서버에 연결하거나 실제 이메일을 보내지 않습니다.

```sh
tools_dir="$(mktemp -d)"
npm install --prefix "$tools_dir" playwright-core @sparticuz/chromium @electric-sql/pglite
cp supabase/tests/{database.mjs,mobile.cjs} "$tools_dir/"
node "$tools_dir/database.mjs"
VITE_ENABLE_CLOUD_BACKUP_PROTOTYPE=true \
VITE_CLOUD_BACKUP_URL=https://unhyu-cloud-test.invalid \
VITE_CLOUD_BACKUP_PUBLISHABLE_KEY=sb_publishable_synthetic_only npm run build
npm run preview -- --host 127.0.0.1 --port 4533 --strictPort
# 별도 터미널: node "$tools_dir/mobile.cjs"
```

브라우저 검증은 Chromium의 두 휴대전화 화면 설정과 가짜 API를 사용합니다. 실제 Safari나 이메일 발송까지 검증했다는 의미는 아닙니다. SQL 권한 검사는 로컬 Postgres 엔진(PGlite)에서 실제 정책을 실행합니다.

시제품의 Supabase SDK는 Node.js 22 이상을 요구합니다. 운영 브랜치 배포 워크플로(Node 20)는 건드리지 않았습니다. 추후 운영에 합치기 전에 CI를 지원되는 Node 버전으로 올리고 다시 검증해야 합니다.
