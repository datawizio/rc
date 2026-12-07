export class Queue<T> {
  private _items: T[] = [];

  public isEmpty() {
    return this._items.length === 0;
  }

  public enqueue(item: T) {
    this._items.push(item);
  }

  public dequeue() {
    return this._items.shift();
  }

  public peek() {
    return this._items[0];
  }
}
