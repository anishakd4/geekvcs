#! /usr/bin/env node

import path from "path";
import fs from "fs/promises";
import crypto from "crypto";
import { diffLines } from "diff";
import chalk from "chalk";
import { Command } from "commander";

const program = new Command();

class Groot {
  constructor(repoPath = ".") {
    this.repoPath = path.join(repoPath, ".groot");
    this.objectsPath = path.join(this.repoPath, "objects"); //.groot/objects
    this.headPath = path.join(this.repoPath, "HEAD"); //.groot/HEAD
    this.indexPath = path.join(this.repoPath, "index"); //.groot/index
    this.init();
  }

  async init() {
    await fs.mkdir(this.objectsPath, { recursive: true });
    try {
      await fs.writeFile(this.headPath, "", { flag: "wx" });
      await fs.writeFile(this.indexPath, JSON.stringify([]), { flag: "wx" });
    } catch (error) {
      console.log("Already initialized the .groot repository.");
    }
  }

  hash(content) {
    return crypto.createHash("sha1").update(content, "utf-8").digest("hex");
  }

  async add(fileToBeAdded) {
    const fileContent = await fs.readFile(fileToBeAdded, { encoding: "utf-8" });
    const fileHash = this.hash(fileContent);
    const newFileHashedObjectPath = path.join(this.objectsPath, fileHash);
    await fs.writeFile(newFileHashedObjectPath, fileContent);
    await this.updateStagingArea(fileToBeAdded, fileHash);
    console.log(`Added file ${fileToBeAdded} with hash ${fileHash}`);
  }

  async updateStagingArea(filePath, fileHash) {
    const indexContent = await fs.readFile(this.indexPath, {
      encoding: "utf-8",
    });
    const index = JSON.parse(indexContent);
    const fileIndex = index.findIndex((item) => item.path === filePath);
    if (fileIndex >= 0) {
      index[fileIndex].hash = fileHash;
    } else {
      index.push({ path: filePath, hash: fileHash });
    }
    await fs.writeFile(this.indexPath, JSON.stringify(index));
  }

  async commit(message) {
    const indexContent = await fs.readFile(this.indexPath, {
      encoding: "utf-8",
    });
    const index = JSON.parse(indexContent);

    const parentCommit = await this.getCurrentHead();

    const commitData = {
      timestamp: new Date().toISOString(),
      message,
      files: index,
      parent: parentCommit,
    };
    const commitString = JSON.stringify(commitData);
    const commitHash = this.hash(commitString);
    const commitPath = path.join(this.objectsPath, commitHash);

    await fs.writeFile(commitPath, commitString);
    await fs.writeFile(this.headPath, commitHash); // Update HEAD to point to new commit
    await fs.writeFile(this.indexPath, JSON.stringify([])); //clear the staging area

    console.log(`Committed successfully created with hash ${commitHash}`);
  }

  async getCurrentHead() {
    try {
      const headContent = await fs.readFile(this.headPath, {
        encoding: "utf-8",
      });
      return headContent.trim();
    } catch (error) {
      return null;
    }
  }

  async log() {
    let currentCommitHash = await this.getCurrentHead();
    console.log("\n\n---- Commit Logs ----");
    while (currentCommitHash) {
      const commitPath = path.join(this.objectsPath, currentCommitHash);

      const commitContent = await fs.readFile(commitPath, {
        encoding: "utf-8",
      });
      const commitData = JSON.parse(commitContent);
      console.log(`Commit: ${currentCommitHash}`);
      console.log(`Date: ${commitData.timestamp}`);
      console.log(`Message: ${commitData.message}`);
      console.log("---------------------------\n");
      currentCommitHash = commitData.parent;
    }
  }

  async showCommitDiff(commitHash) {
    const commitData = JSON.parse(await this.getCommitData(commitHash));

    if (!commitData) {
      console.log("Commit not found.");
      return;
    }

    console.log("Changes in the last commit are:");

    try {
      for (const file of commitData.files) {
        console.log(`File: ${file.path}`);
        const fileContent = await this.getFileContent(file.hash);

        if (commitData.parent) {
          //get the parent commit data
          const parentCommitData = JSON.parse(
            await this.getCommitData(commitData.parent)
          );
          const parentFileContent = await this.getParentFileContent(
            parentCommitData,
            file.path
          );

          if (parentFileContent !== undefined) {
            console.log("\nDiff:");
            const diff = diffLines(parentFileContent, fileContent);

            console.log(diff);

            diff.forEach((part) => {
              // green for additions, red for deletions
              if (part.added) {
                process.stdout.write(chalk.green("++" + part.value)); // green
              } else if (part.removed) {
                process.stdout.write(chalk.red("--" + part.value)); // green
              } else {
                process.stdout.write(chalk.grey(part.value)); // green
              }
            });
            console.log("\n");
          } else {
            console.log(chalk.green("\nNew file added.\n"));
          }
        } else {
          console.log("First Commit, no diffs available.");
        }
      }
      console.log("---------------------------\n");
    } catch (error) {
      console.error("Commit not found.");
    }
  }

  async getParentFileContent(parentCommitData, filePath) {
    const parentFile = parentCommitData.files.find(
      (file) => file.path === filePath
    );

    if (parentFile) {
      //get the file content from the parent commit and return the content
      return await this.getFileContent(parentFile.hash);
    }
  }

  async getCommitData(commitHash) {
    const commitPath = path.join(this.objectsPath, commitHash);
    try {
      const commitContent = await fs.readFile(commitPath, {
        encoding: "utf-8",
      });
      return commitContent;
    } catch (error) {
      console.error("failed to read commit data", error);
      return null;
    }
  }

  async getFileContent(fileHash) {
    const filePath = path.join(this.objectsPath, fileHash);
    try {
      const fileContent = await fs.readFile(filePath, {
        encoding: "utf-8",
      });
      return fileContent;
    } catch (error) {
      console.error("failed to read file content", error);
      return null;
    }
  }
}

// (async () => {
//   const groot = new Groot();

//   // await groot.add("sample.txt");
//   // await groot.add("sample2.txt");
//   // await groot.commit("6th commit");
//   // await groot.log();

//   await groot.showCommitDiff("771cf6bed94b8e221ea87263506c927a0468b2df");
// })();

program.command("init").action(() => {
  new Groot();
});

program.command("add <file>").action(async (file) => {
  const groot = new Groot();
  await groot.add(file);
});

program.command("commit <message>").action(async (message) => {
  const groot = new Groot();
  await groot.commit(message);
});

program.command("log").action(async () => {
  const groot = new Groot();
  await groot.log();
});

program.command("show <commitHash>").action(async (commitHash) => {
  const groot = new Groot();
  await groot.showCommitDiff(commitHash);
});

//console.log(process.argv);
program.parse(process.argv);
