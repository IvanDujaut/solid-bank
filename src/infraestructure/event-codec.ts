export interface EventCodec<E, D> {
  toDTO(event: E): D;
  fromDTO(dto: D): E;
}
