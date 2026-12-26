/** The address of a merge request: https://<host>/<group, and groups in it>/<project>/-/merge_requests/<number>. */
export const MERGE_REQUEST = /^https?:\/\/([\w.-]+(?::\d+)?)\/([\w./-]+?)\/-\/merge_requests\/(\d+)$/;
/** What Cairvio says about a pull request on GitHub, said about a merge request on GitLab when that is where it is. */
export const atPlace = (url: string | undefined, text: string): string => (url && MERGE_REQUEST.test(url) ? text.replaceAll('GitHub', 'GitLab').replaceAll('pull request', 'merge request').replaceAll('Pull request', 'Merge request') : text);
