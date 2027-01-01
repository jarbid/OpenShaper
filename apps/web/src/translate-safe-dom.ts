/**
 * Keep the app working under browser page translation.
 *
 * Chrome's and Edge's "Translate this page" replace the text nodes React rendered with
 * their own `<font>` wrappers. When React later removes or inserts beside a node it
 * remembers, that node is no longer where React left it, the DOM throws
 * `NotFoundError: Failed to execute 'removeChild' on 'Node'`, and the update is lost.
 * A recording from Dec 2026 showed it: a visitor reading the editor in Spanish chose
 * "Add cross-section here" from the right-click menu, the menu closed, and nothing was
 * added. Visitors who translate the page are a real share of OpenShaper's traffic.
 *
 * This is the widely used workaround from the React issue tracker (facebook/react
 * #11538): when the node is no longer a child, skip the operation instead of throwing.
 * The translated text may then lag behind until the next render, but the app keeps
 * running and the user's edit goes through.
 */
export function installTranslateSafeDom(): void {
  if (typeof Node !== 'function' || !Node.prototype) return;
  const proto = Node.prototype as Node & { __openshaperTranslateSafe?: true };
  if (proto.__openshaperTranslateSafe) return;
  proto.__openshaperTranslateSafe = true;

  const removeChild = proto.removeChild;
  proto.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) return child;
    return removeChild.call(this, child) as T;
  };

  const insertBefore = proto.insertBefore;
  proto.insertBefore = function <T extends Node>(this: Node, node: T, child: Node | null): T {
    if (child && child.parentNode !== this) return node;
    return insertBefore.call(this, node, child) as T;
  };
}
