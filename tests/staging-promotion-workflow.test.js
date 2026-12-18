const fs = require('node:fs');
const path = require('node:path');

describe('staging publication handoff', () => {
  it('verifies staging and hands article work to the publication pipeline without creating a release', () => {
    const workflow = fs.readFileSync(
      path.join(__dirname, '..', '.github', 'workflows', 'cd-staging.yml'),
      'utf8'
    );

    expect(workflow).not.toContain('PIXABAY_API_KEY');
    expect(workflow).not.toContain('covers:resolve');
    expect(workflow).toContain('id: source_pr');
    expect(workflow).toContain('pr_number=$pr_number');
    expect(workflow).toContain('Dispatch verified Article Publication candidate');
    expect(workflow).toContain('gh workflow run publish-article.yml');
    expect(workflow).toContain('-f source_sha="$SOURCE_SHA"');
    expect(workflow).toContain('-f staging_pr_number="$STAGING_PR"');

    expect(workflow).not.toContain('PROMOTION_BRANCH');
    expect(workflow).not.toContain('promotion/staging-verified');
    expect(workflow).not.toContain('Prepare frozen production release candidate');
    expect(workflow).not.toContain('Open production release PR');
    expect(workflow).not.toContain('release: v$RELEASE_VERSION');
  });

  it('resolves Pixabay covers before the merge instead of during the staging deploy', () => {
    const covers = fs.readFileSync(
      path.join(__dirname, '..', '.github', 'workflows', 'resolve-pr-covers.yml'),
      'utf8'
    );

    expect(covers).toContain('pull_request:');
    expect(covers).toContain('- staging');
    expect(covers).toContain('github.event.pull_request.head.repo.full_name == github.repository');
    expect(covers).toContain('npm run covers:resolve');
    expect(covers).toContain('gh workflow run ci.yml');
    expect(covers).not.toContain('--force');
  });
});
