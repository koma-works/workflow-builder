/** An error with a message that can be shown to the user */
export class ProjectError extends Error {
  status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "ProjectError";
    this.status = status;
  }
}
