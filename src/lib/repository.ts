// GitHub supplies the live slug. Other builders keep the working issue link until the remote is renamed.
const repository = process.env.GITHUB_REPOSITORY || process.env.PUBLIC_REPOSITORY || "ntgmc/CukWise";
if (!/^[\w-]+\/[\w-][\w.-]*$/.test(repository)) throw new Error("仓库标识应为 owner/repo。");
export const repositoryUrl = `https://github.com/${repository}`;
