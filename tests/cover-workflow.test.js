const fs = require('node:fs');
const path = require('node:path');

describe('cover review workflows', () => {
  it('shows ranked previews in manual article cover pull requests', () => {
    const workflow = fs.readFileSync(
      path.join(__dirname, '..', '.github', 'workflows', 'article-cover.yml'),
      'utf8'
    );

    expect(workflow).toContain('--report "$report"');
    expect(workflow).toContain('scripts/render-cover-review.js');
    expect(workflow).toContain('--report /tmp/cover-report.json');
    expect(workflow).toContain('--commit "$cover_commit"');
    expect(workflow).toContain('Candidate previews are shown only for editorial review');
  });

  it('shows selected covers and ranked candidates in backfill pull requests', () => {
    const workflow = fs.readFileSync(
      path.join(__dirname, '..', '.github', 'workflows', 'backfill-article-covers.yml'),
      'utf8'
    );

    expect(workflow).toContain('/tmp/cover-candidates/${slug}.json');
    expect(workflow).toContain('uses: ./.github/actions/setup-cover-tooling');
    expect(workflow).toContain('scripts/rerank-cover-candidates-e5.js');
    expect(workflow).toContain('--reports-dir /tmp/cover-candidates');
    expect(workflow).toContain('--cache-dir "$RAG_MODEL_CACHE"');
    expect(workflow).toContain('scripts/select-diverse-cover-candidates.js');
    expect(workflow).toContain('--output /tmp/cover-selection.json');
    expect(workflow).toContain('--selection-list /tmp/cover-selection.list');
    expect(workflow).toContain('--select-id "$image_id" --score "$semantic_score"');
    expect(workflow).toContain('--selection-manifest /tmp/cover-selection.json');
    expect(workflow).toContain('scripts/render-cover-review.js');
    expect(workflow).toContain('--reports-dir /tmp/cover-candidates');
    expect(workflow).toContain('--commit "$cover_commit"');
    expect(workflow).toContain('--compact > "$body_file"');
    expect(workflow).toContain("<<'EOF'");
    expect(workflow).toContain('scope:');
    expect(workflow).toContain('--include-covered');
    expect(workflow).toContain('args=(--include-covered --all)');
    expect(workflow).toContain('args=(--limit "$BATCH_SIZE")');
    expect(workflow).toContain("pr_title='feat: review existing article covers'");
    expect(workflow).toContain("'.github/cover-backfill-request.txt'");
    expect(workflow).toContain("github.event_name == 'workflow_dispatch' && inputs.scope || 'all'");
    expect(workflow).toContain("github.event_name == 'workflow_dispatch' && inputs.batch_size || '20'");
    expect(workflow).toContain('node scripts/list-missing-cover-posts.js "${args[@]}"');
    expect(workflow).toContain('[ -n "$post" ] || continue');
  });

  it('keeps cover tooling setup in one composite action', () => {
    const action = fs.readFileSync(
      path.join(__dirname, '..', '.github', 'actions', 'setup-cover-tooling', 'action.yml'),
      'utf8'
    );

    expect(action).toContain('using: composite');
    expect(action).toContain('Install semantic cover ranking dependencies');
    expect(action).toContain('--onnxruntime-node-install=skip');
    expect(action).toContain('path: .cache/kernel-grep-models');
    expect(action).toContain('path: .cache/pixabay');
  });
});
